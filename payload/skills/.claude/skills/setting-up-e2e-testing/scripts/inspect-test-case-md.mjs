#!/usr/bin/env node
// テストケースの md を読み、工程、形の問題、足りない列と節、写しの状態を JSON で出す(step 2-3)。
// 使い方: node inspect-test-case-md.mjs <テストケースの md のパス> <アプリのリポジトリのパス>
// 列「結果」は、結果(合格、不合格、保留)と、古い名前の結果(合格、不合格、未実施)のどちらも受ける。
// 終了コード: 0 は進めてよい、1 は 14 列の古い形か、足りない列か節があるか、行が 0 行か、写しが結果の値を持つ、2 は呼び出しの誤りか、読めない。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [mdPath, appPath] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!mdPath || !appPath) stop('inspect-test-case-md.mjs <テストケースの md のパス> <アプリのリポジトリのパス>');
let text;
try { text = fs.readFileSync(mdPath, 'utf8'); } catch { stop(`読めない: ${mdPath}`); }
const git = spawnSync('git', ['-C', appPath, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
if (git.status !== 0) stop(`git のリポジトリでない: ${appPath}`);

const RESULT_NAMES = ['結果(合格、不合格、保留)', '結果(合格、不合格、未実施)'];
const RESULT_COLS = [...RESULT_NAMES, '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const NEED_COLS = ['ID', '前提条件', '準備', '手順', '期待結果', ...RESULT_COLS.slice(2)];
const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
function tables(src) {
  const lines = src.split('\n');
  const out = [];
  let head = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    const h = l.match(/^#{1,6}\s+(.*)$/);
    if (h) { head = h[1].trim(); continue; }
    if (l.trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const t = { head, cols: cells(l), rows: [] };
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { t.rows.push(cells(lines[i])); i++; }
      i--;
      out.push(t);
    }
  }
  return out;
}

const missing = [];
const stage = text.split('\n')[0].match(/^#\s+(.+)のテストケース\s*$/)?.[1] ?? '';
if (!stage) missing.push('1 行目の見出し「# <工程>のテストケース」');
const all = tables(text);
const main = all[0] ?? { cols: [], rows: [] };
if (!RESULT_NAMES.some((n) => main.cols.includes(n))) missing.push(`列「${RESULT_NAMES[0]}」`);
for (const c of NEED_COLS) if (!main.cols.includes(c)) missing.push(`列「${c}」`);
if (!all.some((t) => t.head === '仮に決めた点')) missing.push('節「仮に決めた点」の表');
const ids = main.cols.includes('ID') ? main.rows.map((r) => r[main.cols.indexOf('ID')]) : [];
const formProblem = main.cols.includes('つながる前の行') ? 'なし' : '列「つながる前の行」を持たない 14 列の古い形である';
const testBase = (text.match(/^- テストベース:\s*(.*)$/m)?.[1] ?? '').split('、').map((s) => s.trim()).filter(Boolean);

const copyPath = path.join(appPath, 'e2e', 'テストケース', `テストケース-${stage}.md`);
let copyHasResults = false;
if (stage && fs.existsSync(copyPath)) {
  const c = tables(fs.readFileSync(copyPath, 'utf8'))[0];
  if (c) copyHasResults = c.rows.some((r) => RESULT_COLS.some((n) => c.cols.includes(n) && (r[c.cols.indexOf(n)] ?? '') !== ''));
}

const result = { 工程: stage, 形の問題: formProblem, 行の数: ids.length, '行の ID': ids, 足りない列と節: missing, 写しのパス: copyPath, 写しが結果の値を持つ: copyHasResults, テストベース: testBase };
console.log(JSON.stringify(result, null, 2));
process.exit(formProblem !== 'なし' || missing.length > 0 || ids.length === 0 || copyHasResults ? 1 : 0);
