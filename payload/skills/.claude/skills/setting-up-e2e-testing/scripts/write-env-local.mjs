#!/usr/bin/env node
// e2e/.env.local に、ない変数の行だけを、乱数のパスワードで足す(step 7-4)。値は画面に出さない。
// 使い方: node write-env-local.mjs <e2e のフォルダ> <e2e の名前>...
// 引数は e2e の名前だけを受ける。「=」を含む引数は、パスワードの字を渡す呼び出しの誤りで、その引数を画面に出さずに止める。名前の形の誤りも、引数の字を出さず、引数の番号だけを出す。
// テストケースが字のまま書いたパスワードと、事前準備のアカウントのパスワードは、使う人がパスワードのファイルに置き、このスクリプトには渡さない。
// 終了コード: 0 は書けた、2 は呼び出しの誤りか、書けない。
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const [dir, ...names] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!dir || names.length === 0) stop('write-env-local.mjs <e2e のフォルダ> <e2e の名前>...');
if (names.some((n) => n.includes('='))) stop('引数は e2e の名前だけを受ける。「=」を含む引数(パスワードの字)は渡さない');
names.forEach((n, i) => { if (!/^[a-z0-9][a-z0-9-]*$/.test(n)) stop(`${i + 2} 番目の引数: e2e の名前は英小文字と数字と - だけ`); });
const file = path.join(dir, '.env.local');
const varName = (n) => `E2E_USER_${n.toUpperCase().replace(/-/g, '_')}_PASSWORD`;
try {
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const have = new Set(now.split('\n').map((l) => l.split('=')[0].trim()).filter(Boolean));
  const add = [...new Set(names)].filter((n) => !have.has(varName(n)));
  const lines = add.map((n) => `${varName(n)}=E2e-${randomBytes(12).toString('base64url')}`);
  if (lines.length > 0) fs.appendFileSync(file, (now === '' || now.endsWith('\n') ? '' : '\n') + lines.join('\n') + '\n', { mode: 0o600 });
  if (fs.existsSync(file)) fs.chmodSync(file, 0o600);
  console.log(`書いた変数の数: ${lines.length}`);
  console.log(`前からあった変数の数: ${new Set(names).size - lines.length}`);
} catch (e) {
  stop(`書けない: ${file}: ${e.message}`);
}
