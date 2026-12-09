#!/usr/bin/env node
// e2e/.env.local に、ない変数の行だけを、乱数のパスワードで足す(step 7-4)。値は画面に出さない。
// 使い方: node write-env-local.mjs <e2e のフォルダ> <e2e の名前 か e2e の名前=字のまま書かれたパスワード>...
// 「<e2e の名前>=<値>」は、人が承認したテストケースか、アプリの標準の文書かテスト用の利用者の表(既にある利用者)が字のまま書いたパスワードで、乱数にせず、その値の行にする(違う値の行があれば入れ直す)。
// 終了コード: 0 は書けた、2 は呼び出しの誤りか、書けない。
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const [dir, ...args] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!dir || args.length === 0) stop('write-env-local.mjs <e2e のフォルダ> <e2e の名前 か e2e の名前=テストケースのパスワード>...');
const given = new Map(args.map((a) => [a.split('=')[0], a.includes('=') ? a.slice(a.indexOf('=') + 1) : null]));
for (const [n, v] of given) if (!/^[a-z0-9][a-z0-9-]*$/.test(n) || v === '' || /[\r\n]/.test(v ?? '')) stop(`e2e の名前は英小文字と数字と - だけで、値は空でなく改行を持たない: ${n}`);
const names = [...given.keys()];
const file = path.join(dir, '.env.local');
const varName = (n) => `E2E_USER_${n.toUpperCase().replace(/-/g, '_')}_PASSWORD`;
try {
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const have = new Set(now.split('\n').map((l) => l.split('=')[0].trim()).filter(Boolean));
  const fixed = names.filter((n) => given.get(n) !== null && have.has(varName(n)));
  const kept = now.split('\n').map((l) => { const n = fixed.find((x) => l.split('=')[0].trim() === varName(x)); return n ? `${varName(n)}=${given.get(n)}` : l; }).join('\n');
  const reset = fixed.filter((n) => !now.split('\n').includes(`${varName(n)}=${given.get(n)}`)).length;
  if (reset > 0) fs.writeFileSync(file, kept, { mode: 0o600 });
  const add = names.filter((n) => !have.has(varName(n)));
  const lines = add.map((n) => `${varName(n)}=${given.get(n) ?? `E2e-${randomBytes(12).toString('base64url')}`}`);
  if (lines.length > 0) fs.appendFileSync(file, (kept === '' || kept.endsWith('\n') ? '' : '\n') + lines.join('\n') + '\n', { mode: 0o600 });
  if (fs.existsSync(file)) fs.chmodSync(file, 0o600);
  console.log(`書いた変数の数: ${lines.length}`);
  console.log(`入れ直した変数の数: ${reset}`);
  console.log(`前からあった変数の数: ${names.length - lines.length - reset}`);
} catch (e) {
  stop(`書けない: ${file}: ${e.message}`);
}
