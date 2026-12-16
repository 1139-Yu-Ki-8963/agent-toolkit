#!/usr/bin/env node
// 目的: secrets/generated.env に、追加する利用者ごとの E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行を、乱数のパスワードで追加する。使う人が実行する。値は画面に出さない
// 引数: "<e2e のフォルダ>" <名前> <呼び名> [<名前> <呼び名> ...]
// 読むもの: <e2e のフォルダ>/secrets/users.env と secrets/generated.env(<名前> だけを見る)
// 書くもの: <e2e のフォルダ>/secrets/generated.env(権限 600)
// 終了コード: 0 は書けた。2 は呼び出しの誤りか、書けない
// <名前> は E2E_ で始まる英大文字と数字と _ の字。ID は e2e- と、<名前> の E2E_ のあとを英小文字にし _ を - にした字。_ROLE は呼び名の字のまま。
// generated.env にすでにある <名前> は書かない。users.env にある <名前> を渡したときは、どの行も書かずに止める(2 つのファイルに同じ <名前> を置かない)。
// 引数は <名前> と呼び名だけを受ける。「=」を含む引数は、パスワードの字を渡す呼び出しの誤りで、その引数を画面に出さずに止める。
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { randomBytes } from 'node:crypto';

const [dir, ...pairs] = process.argv.slice(2);
const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
if (!dir || pairs.length === 0 || pairs.length % 2 !== 0) stop('引数が足りないか、<名前> と呼び名の組になっていない', 'node write-generated-env.mjs "<e2e のフォルダ>" <名前> <呼び名> [<名前> <呼び名> ...] の形で実行し直す');
if (pairs.some((a) => a.includes('='))) stop('「=」を含む引数(パスワードの字)を受け取った', '引数を <名前> と呼び名だけにして実行し直す。パスワードの字は渡さない');
const want = [];
// 引数を <名前> と呼び名の組ごとに読むため
for (let i = 0; i < pairs.length; i += 2) {
  const [key, role] = [pairs[i], pairs[i + 1].trim()];
  // 追加した利用者を名前で見分け、check-users-env.mjs の確かめを通るようにするため
  if (!/^E2E_[A-Z0-9_]+$/.test(key)) stop(`${i + 2} 番目の引数: <名前> が E2E_ で始まる英大文字と数字と _ だけの字でない`, '<名前> を E2E_ で始まる英大文字と数字と _ だけの字に直して実行し直す');
  // .env の 1 行の値として崩れずに書けるようにするため
  if (role === '' || /["\n\r\\]/.test(role)) stop(`${i + 3} 番目の引数: 呼び名が空か、" か \\ か改行を持つ`, '呼び名を、テストケースの前提条件の「だれ:」の語のまま、これらの字を除いて渡し直す');
  if (!want.some((w) => w.key === key)) want.push({ key, role });
}
const file = path.join(dir, 'secrets', 'generated.env');
// 2 つのファイルにある利用者を、_ID の変数の名前から <名前> だけで知るため
const keysIn = (p) => (fs.existsSync(p) ? Object.keys(parseEnv(fs.readFileSync(p, 'utf8'))).map((k) => k.match(/^E2E_USER_([A-Za-z0-9_]+)_ID$/)?.[1]).filter(Boolean) : []);
try {
  const inUsers = new Set(keysIn(path.join(dir, 'secrets', 'users.env')));
  const clash = want.filter((w) => inUsers.has(w.key)).map((w) => w.key);
  if (clash.length > 0) stop(`users.env にある <名前> は追加しない: ${clash.join('、')}`, '引数から、その <名前> を除いて実行し直す');
  const have = new Set(keysIn(file));
  const add = want.filter((w) => !have.has(w.key));
  // 空白か #、一重引用符、逆引用符を持つ呼び名を、parseEnv が同じ字で読めるようにするため
  const quote = (v) => (/[\s#'`]/.test(v) ? `"${v}"` : v);
  const lines = add.flatMap(({ key, role }) => [
    // アプリの中で、追加した利用者を ID で見分けられるようにするため(slice(4) で E2E_ を除く)
    `E2E_USER_${key}_ID=e2e-${key.slice(4).toLowerCase().replaceAll('_', '-')}`,
    `E2E_USER_${key}_ROLE=${quote(role)}`,
    // 英大文字と英小文字と数字と記号を持つ、推し量れないパスワードにするため(12 バイトの乱数の base64url)
    `E2E_USER_${key}_PASSWORD=E2e-${randomBytes(12).toString('base64url')}`,
  ]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  // 前からある行を変えずに、ほかの利用者に読ませない権限 600 で追加するため
  if (lines.length > 0) fs.appendFileSync(file, (now === '' || now.endsWith('\n') ? '' : '\n') + lines.join('\n') + '\n', { mode: 0o600 });
  if (fs.existsSync(file)) fs.chmodSync(file, 0o600);
  console.log(`書いた利用者の数: ${add.length}`);
  console.log(`前からあった利用者の数: ${want.length - add.length}`);
} catch (e) {
  stop(`書けない: ${file}(${e.code ?? e.message})`, 'secrets/ のフォルダの書き込みの権限を確かめ、使う人が同じコマンドを実行し直す');
}
