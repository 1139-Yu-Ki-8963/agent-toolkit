#!/usr/bin/env node
// 目的: テストケースの md を読み、実行の種類、工程、形の問題、足りない列と節、元の md の絶対パス、場所のファイルのパスを JSON で出す。md のパスが「なし」のときは、アプリのリポジトリが git のリポジトリかだけを確かめ、土台の実行の JSON を出す。テストケースの md は書き換えない
// 引数: "<テストケースの md のパスか なし>" "<アプリのリポジトリのパス>"
// 読むもの: <テストケースの md のパス>(「なし」のときは読まない)
// 書くもの: なし(JSON を標準出力に出し、中止するときは「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を標準エラーに出す)
// 終了コード: 0 は進めてよい。1 は 14 列の古い形か、足りない列か節があるか、行が 0 行か、土台の実行でアプリのリポジトリが git のリポジトリでない。2 は呼び出しの誤りか、読めないか、md ありの実行でアプリのリポジトリが git のリポジトリでない
// 列「結果」は、結果(合格、不合格、保留)と、古い名前の結果(合格、不合格、未実施)のどちらも受ける。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [mdPath, appPath] = process.argv.slice(2);
// 中止の表示の「理由」と「ユーザーが次にすること」を、実行者が写せる 2 行で出すため
const abort = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const firstLine = (r) => `${r.stderr || ''}${r.stdout || ''}`.split('\n').find((l) => l.trim()) ?? '';
const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
if (!mdPath || !appPath) stop('引数が足りない', 'node inspect-test-case-md.mjs "<テストケースの md のパスか なし>" "<アプリのリポジトリのパス>" の形で実行し直す');
// md のパスが「なし」の依頼は土台の実行で、テストケースの md とテストベースを読まず、git のリポジトリかだけを見るため
if (mdPath === 'なし') {
  const g = spawnSync('git', ['-C', appPath, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' });
  if (g.status !== 0) abort(1, `${appPath} が git のリポジトリでない(${firstLine(g)})。`, 'アプリのリポジトリのパスを確かめてから、もう一度依頼する。');
  console.log(JSON.stringify({ 実行の種類: '土台の実行', 工程: '土台', 形の問題: 'なし', 行の数: 'なし', '行の ID': 'なし', 足りない列と節: [], '元の md の絶対パス': 'なし', 場所のファイルのパス: 'なし', テストベース: 'なし' }, null, 2));
  process.exit(0);
}
const unreadable = (detail) => abort(2, `テストケースの md ${mdPath} を読めないか、${appPath} が git のリポジトリでない(${detail})。`, 'テストケースの md のパスとアプリのリポジトリのパスを確かめてから、もう一度依頼する。');
let text;
try { text = fs.readFileSync(mdPath, 'utf8'); } catch (e) { unreadable(`読めない: ${mdPath}`); }
const git = spawnSync('git', ['-C', appPath, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
if (git.status !== 0) unreadable(`git のリポジトリでない: ${appPath}`);

// 列「結果」の新しい名前と古い名前の、どちらの md も受けるため
const RESULT_NAMES = ['結果(合格、不合格、保留)', '結果(合格、不合格、未実施)'];
// 列「結果」を除く必須の列のうち、ないものを足りないものに数えるため
const NEED_COLS = ['ID', '前提条件', '準備', '手順', '期待結果', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
// 両端の | を除き、逆斜線で逃がした \| をセルの中の字として残して、列の区切りの | だけで分けるため
const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
function tables(src) {
  const lines = src.split('\n');
  const out = [];
  let head = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // ``` か ~~~ のコードの囲みの中の表を数えないため
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    // 見出しの行から節の名前を取り出し、次の表がどの節のものかを知るため
    const h = l.match(/^#{1,6}\s+(.*)$/);
    if (h) { head = h[1].trim(); continue; }
    // 次の行が | と - と : と空白だけの区切りの行のときだけを、表の始まりとするため
    if (l.trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const t = { head, cols: cells(l), rows: [] };
      // 見出しの行と区切りの行を飛ばし、本体の行から読むため
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { t.rows.push(cells(lines[i])); i++; }
      // 繰り返しの i++ で、表のあとの行を読み飛ばさないため
      i--;
      out.push(t);
    }
  }
  return out;
}

const missing = [];
// 1 行目の見出し「# <工程>のテストケース」から工程の語を取り出し、場所のファイルのパスを決めるため
const stage = text.split('\n')[0].match(/^#\s+(.+)のテストケース\s*$/)?.[1] ?? '';
if (!stage) missing.push('1 行目の見出し「# <工程>のテストケース」');
const all = tables(text);
// テストケースの md の決まりで、最初の表がテストケースの表のため
const main = all[0] ?? { cols: [], rows: [] };
if (!RESULT_NAMES.some((n) => main.cols.includes(n))) missing.push(`列「${RESULT_NAMES[0]}」`);
for (const c of NEED_COLS) if (!main.cols.includes(c)) missing.push(`列「${c}」`);
if (!all.some((t) => t.head === '仮に決めた点')) missing.push('節「仮に決めた点」の表');
const ids = main.cols.includes('ID') ? main.rows.map((r) => r[main.cols.indexOf('ID')]) : [];
const formProblem = main.cols.includes('つながる前の行') ? 'なし' : '列「つながる前の行」を持たない 14 列の古い形である';
// 冒頭の行「- テストベース:」の、読点で並んだパスを 1 つずつ集めるため
const testBase = (text.match(/^- テストベース:\s*(.*)$/m)?.[1] ?? '').split('、').map((s) => s.trim()).filter(Boolean);

// 準備の検査と automating-e2e-test-execution が元の md を見つけるための、元の md の絶対パスと、それを 1 行で書く場所のファイルのパス。
const absPath = fs.realpathSync(mdPath);
const placePath = path.join(path.resolve(appPath), 'e2e', 'cases', stage, 'テストケースの場所.txt');

const result = { 実行の種類: 'md ありの実行', 工程: stage, 形の問題: formProblem, 行の数: ids.length, '行の ID': ids, 足りない列と節: missing, '元の md の絶対パス': absPath, 場所のファイルのパス: placePath, テストベース: testBase };
console.log(JSON.stringify(result, null, 2));
// 失敗の文を標準エラーに出し、直す箇所と直し方を持たせるため
const problems = [];
if (formProblem !== 'なし') problems.push(`${mdPath} は、${formProblem}`);
if (missing.length > 0) problems.push(`${mdPath} に、足りない列か節がある(${missing.join('、')})`);
if (ids.length === 0) problems.push(`${mdPath} のテストケースの表に、行が 0 行しかない`);
for (const p of problems) console.error(`${p}。直し方: designing-black-box-test-cases で、テストケースの md を 15 列の今の形で作り直し、人が承認してから、もう一度依頼してもらう`);
// 中止の理由は、形の問題、足りない列と節、0 行の順に、最初に当たる 1 つにするため(元の step 2-4 の中止の順)
if (formProblem !== 'なし') abort(1, `テストケースの md ${mdPath} が、リファレンス references/テストケースの md の形.md の「古い方法」の章が中止とする形である(${formProblem})。`, 'designing-black-box-test-cases でテストケースの md を今の形(15 列)で作り直し、ユーザーが承認してから、もう一度依頼する。');
if (missing.length > 0) abort(1, `テストケースの md ${mdPath} に、${missing.join('、')} がない。`, 'designing-black-box-test-cases でテストケースの md を作ってから、もう一度依頼する。');
if (ids.length === 0) abort(1, `テストケースの md ${mdPath} のテストケースの表が 0 行である。`, 'designing-black-box-test-cases でテストケースの md を作ってから、もう一度依頼する。');
process.exit(0);
