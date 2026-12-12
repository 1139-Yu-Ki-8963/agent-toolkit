#!/usr/bin/env node
// 目的: secrets/users.env の既にある利用者 1 人の ID とパスワードで、アプリのログインの API に 1 回ログインし、応答の状態の数だけを出す。ID とパスワードの字は、引数にも出力にも出さない。
// 引数: "<e2e のフォルダ>" <名前> "<ログインの API の URL>" <ユーザー名の欄> <パスワードの欄>(<名前> は E2E_USER_<名前>_ID の <名前>)
// 読むもの: <e2e のフォルダ>/secrets/users.env(check-users-env.mjs の readSecrets で読み、値は出さない)
// 書くもの: なし(応答の状態の数を標準出力に 1 行出す。応答がないときは「応答なし」)
// 終了コード: 0 はログインの応答が成功(2xx)。1 はログインの応答が成功でないか、応答がないか、<名前> の 3 行が users.env にない。2 は呼び出しの誤りか、users.env がないか読めない
import fs from 'node:fs';
import path from 'node:path';
import { readSecrets } from './check-users-env.mjs';

const stop = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const [e2e, name, url, userField, passField, ...extra] = process.argv.slice(2);
if (!e2e || !name || !url || !userField || !passField || extra.length > 0) {
  stop('login-with-existing-user.mjs の引数の数が違う', 'node login-with-existing-user.mjs "<e2e のフォルダ>" <名前> "<ログインの API の URL>" <ユーザー名の欄> <パスワードの欄> の形で実行し直す。');
}
if (!fs.existsSync(path.join(e2e, 'secrets', 'users.env'))) {
  stop('既にある利用者でのログインのコマンドを実行できない(secrets/users.env がない)。', '`データ.kinds` の欄 count の手段と、アプリのログインの API がこのマシンで実行できるかを確かめてから、もう一度依頼する。');
}
let user;
try {
  user = readSecrets(e2e).users.find((u) => u.file === 'users.env' && u.key === name);
} catch (e) {
  stop(`既にある利用者でのログインのコマンドを実行できない(secrets/users.env を読めない: ${e.code ?? 'ファイルの形が .env の形でない'})。`, '`データ.kinds` の欄 count の手段と、アプリのログインの API がこのマシンで実行できるかを確かめてから、もう一度依頼する。');
}
if (!user) { console.log('応答なし'); process.exit(1); }
try {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ [userField]: user.id, [passField]: user.password }),
    // 待ちの上限 15 秒: ログインはパスワードの検証と状態の書き込みで応答の確かめより遅いので、応答の確かめの 10 秒より長くする
    signal: AbortSignal.timeout(15000),
  });
  console.log(res.status);
  process.exit(res.ok ? 0 : 1);
} catch {
  console.log('応答なし');
  process.exit(1);
}
