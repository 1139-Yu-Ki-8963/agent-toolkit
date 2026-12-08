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
if (!fs.existsSync('手引き.md')) usage('ファイルがない: 手引き.md');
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

// 手引きの見出し「画面の一覧とたどり方」の下の表の、列の名前と行を取り出す。コードの囲みの中は読まない。
function screens() {
  const lines = read('手引き.md').split('\n');
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
  let head = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { head = h[1].trim(); continue; }
    if (head !== '画面の一覧とたどり方' || !lines[i].trim().startsWith('|') || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) continue;
    const rows = [];
    for (let k = i + 2; k < lines.length && lines[k].trim().startsWith('|'); k++) rows.push(cells(lines[k]));
    return { cols: cells(lines[i]), rows };
  }
  return usage('手引き.md に、見出し「画面の一覧とたどり方」の下の表がない');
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

// テストのファイルと、テストが呼ぶ準備の部品(tests/fixtures.ts、prep/、services/ の .ts)の app.open( と goto( の第 1 引数が、
// 手引きの表「画面の一覧とたどり方」で列「URL で開いてよい」が「はい」の行の列「URL」の型のどれかに当たる。
const t = screens();
const uc = t.cols.indexOf('URL');
const oc = t.cols.indexOf('URL で開いてよい');
if (uc < 0 || oc < 0) fail('手引き.md: 表「画面の一覧とたどり方」に、列「URL」か「URL で開いてよい」がない');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pats = uc < 0 || oc < 0 ? [] : t.rows.filter((r) => r[oc] === 'はい').map((r) => r[uc].replace(/`/g, '').split('?')[0].trim())
  .map((u) => new RegExp(`^${u.split(/(:[A-Za-z_][A-Za-z0-9_]*)/).map((x, i) => (i % 2 ? '[^/]+' : esc(x))).join('')}$`, 'u'));
const opens = [...files.map((f) => path.join('tests', f)), path.join('tests', 'fixtures.ts'), ...walk(['prep', 'services'])]
  .filter((f) => f.endsWith('.ts') && fs.existsSync(f));
for (const f of opens) {
  const s = read(f);
  const shown = f.split(path.sep).join('/');
  const re = /(?:\bapp\.open|\bgoto)\s*\(\s*/g;
  let m;
  while ((m = re.exec(s))) {
    const at = m.index + m[0].length;
    const line = s.slice(0, m.index).split('\n').length;
    const q = s[at];
    let end = -1;
    if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
    const rest = end < 0 ? '' : s.slice(end + 1).trimStart()[0];
    if (end < 0 || (rest !== ',' && rest !== ')')) { fail(`${shown}:${line}: ${s.slice(at).split(/[)\n]/)[0].trim()}`); continue; }
    const lit = s.slice(at + 1, end);
    const url = (q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit).split('?')[0];
    if (!pats.some((p) => p.test(url))) fail(`${shown}:${line}: ${lit}`);
  }
}

for (const e of errors) console.log(e);
console.log(errors.length > 0 ? `問題あり: 静的な確かめ ${errors.length} 件` : '問題なし: 静的な確かめ');
process.exit(errors.length > 0 ? 1 : 0);
