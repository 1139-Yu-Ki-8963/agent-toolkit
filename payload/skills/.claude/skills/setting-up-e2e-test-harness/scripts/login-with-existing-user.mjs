#!/usr/bin/env node
// 目的: secrets/users.env の既にある利用者 1 人の ID とパスワードで、アプリのログインの API に 1 回ログインし、応答の状態の数だけを出す。ID とパスワードの字は、引数にも出力にも出さない。
// 引数: "<e2e のフォルダ>" <名前> "<ログインの API の URL>" <ユーザー名の欄> <パスワードの欄> [--form](<名前> は E2E_USER_<名前>_ID の <名前>。--form は、ログインの画面がパスワードをフォームで受けるとき(JSON でなく application/x-www-form-urlencoded の本文で送る形)に付ける)
// 読むもの: <e2e のフォルダ>/secrets/users.env(check-users-env.mjs の readSecrets で読み、値は出さない)
// 書くもの: なし(応答の状態の数を標準出力に 1 行出す。応答がないときは「応答なし」)
// 終了コード: 0 はログインの応答が成功(JSON のときは 2xx)。1 はログインの応答が成功でないか、応答がないか、<名前> の 3 行が users.env にない。2 は呼び出しの誤りか、users.env がないか読めない
// --form のときは、リダイレクトを追わず、応答の状態が 200 から 399 で、Cookie を設定し(set-cookie がある)、移し先がログインの URL のパスでないときを、ログインの成功とする。
import fs from 'node:fs';
import path from 'node:path';
import { readSecrets } from './check-users-env.mjs';

const stop = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const [e2e, name, url, userField, passField, ...extra] = process.argv.slice(2);
if (!e2e || !name || !url || !userField || !passField || extra.length > 1 || (extra.length === 1 && extra[0] !== '--form')) {
  stop('login-with-existing-user.mjs の引数の数が違う', 'node login-with-existing-user.mjs "<e2e のフォルダ>" <名前> "<ログインの API の URL>" <ユーザー名の欄> <パスワードの欄> [--form] の形で実行し直す。');
}
if (!fs.existsSync(path.join(e2e, 'secrets', 'users.env'))) {
  stop('既にある利用者でのログインのコマンドを実行できない(secrets/users.env がない)。', '使う人が、secrets/users.env に既にある利用者を E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行で置くか、権限と形を読める状態に直してから、もう一度依頼する。');
}
let user;
try {
  user = readSecrets(e2e).users.find((u) => u.file === 'users.env' && u.key === name);
} catch (e) {
  stop(`既にある利用者でのログインのコマンドを実行できない(secrets/users.env を読めない: ${e.code ?? 'ファイルの形が .env の形でない'})。`, '使う人が、secrets/users.env に既にある利用者を E2E_USER_<名前>_ID、E2E_USER_<名前>_ROLE、E2E_USER_<名前>_PASSWORD の 3 行で置くか、権限と形を読める状態に直してから、もう一度依頼する。');
}
if (!user) { console.log('応答なし'); process.exit(1); }
try {
  const form = extra[0] === '--form';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
    body: form ? new URLSearchParams({ [userField]: user.id, [passField]: user.password }).toString() : JSON.stringify({ [userField]: user.id, [passField]: user.password }),
    // フォームのログインは、成功すると移し先へ移すので、移した先でなく、ログインの応答そのものを見る
    redirect: form ? 'manual' : 'follow',
    // 待ちの上限 15 秒: ログインはパスワードの検証と状態の書き込みで応答の確かめより遅いので、応答の確かめの 10 秒より長くする
    signal: AbortSignal.timeout(15000),
  });
  console.log(res.status);
  if (!form) process.exit(res.ok ? 0 : 1);
  // ログインのフォームの成功は、Cookie の設定があり、ログインの画面へ戻されないこと
  const to = res.headers.get('location');
  const back = to !== null && new URL(to, url).pathname === new URL(url).pathname;
  process.exit(res.status >= 200 && res.status < 400 && res.headers.getSetCookie().length > 0 && !back ? 0 : 1);
} catch {
  console.log('応答なし');
  process.exit(1);
}
