#!/usr/bin/env node
// テストのファイルを静的に確かめる(step 3-7)。カレントのフォルダは <e2e のフォルダ>。
// 使い方: node check-test-files.mjs <工程>
// 終了コード: 0 は合格、1 は違反あり、2 は呼び出しの誤りか、読むファイルがない。
import fs from 'node:fs';
import path from 'node:path';

const [stage] = process.argv.slice(2);
const errors = [];
const fail = (m) => errors.push(m);
const usage = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!stage) usage('check-test-files.mjs <工程>');
if (!fs.existsSync('tests')) usage('フォルダがない: tests');
if (!fs.existsSync('e2e.config.ts')) usage('ファイルがない: e2e.config.ts');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return usage(`読めない: ${p}(${e.code})`); } };
const SKIP = /(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$/;

// フォルダの下のファイルを集める。依存のフォルダとログインの状態のフォルダは読まない。
function walk(roots) {
  const out = [];
  const go = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) { if (!SKIP.test(p)) for (const n of fs.readdirSync(p)) go(path.join(p, n)); }
    else if (st.size < 10_000_000) out.push(p);
  };
  roots.forEach(go);
  return out;
}

// tests/<工程>-*.e2e.ts が 1 つ以上あり、すべてが expect( を持つ。
const files = fs.readdirSync('tests').filter((f) => f.startsWith(`${stage}-`) && f.endsWith('.e2e.ts'));
if (files.length === 0) fail(`tests/${stage}-*.e2e.ts がない`);
for (const f of files) if (!/\bexpect\s*\(/.test(read(path.join('tests', f)))) fail(`tests/${f}: expect がない`);
// コードのファイルが、AI の手順(agent)を使わず、パスワードを文字列で書かない。
const code = walk(['tests', 'prep', 'services', 'e2e.config.ts']).filter((f) => /\.(ts|mts|js|mjs)$/.test(f));
for (const f of code) {
  const s = read(f);
  const shown = f.split(path.sep).join('/');
  if (/\bagent\s*\.|[{,]\s*agent\s*[,}]/.test(s)) fail(`${shown}: AI の手順(agent)を使っている`);
  if (/password\s*:\s*['"`][^'"`]+['"`]/.test(s)) fail(`${shown}: パスワードを文字列で書いている`);
}
if (/\bagents\s*:/.test(read('e2e.config.ts'))) fail('e2e.config.ts: agents を持つ');

for (const e of errors) console.log(e);
console.log(errors.length > 0 ? `問題あり: 静的な確かめ ${errors.length} 件` : '問題なし: 静的な確かめ');
process.exit(errors.length > 0 ? 1 : 0);
