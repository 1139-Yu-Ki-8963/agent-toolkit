#!/usr/bin/env node
// 目的: 結果のファイル cases/<工程>/結果-<番号>.md の列「結果(合格、不合格、保留)」の値ごとの行の数を数え、終わりの条件の結果の行「- 結果の件数: …」を作る(step 7-9)
// 引数: "<結果のファイルのパス>"
// 読むもの: 結果のファイルの最初の表の、列「ID」と「結果(合格、不合格、保留)」だけ
// 書くもの: なし(標準出力に、5 つの結果の値ごとの「<値>: <数> 件」の行と、「- 結果の件数: 合格 <数> 件、不合格(アプリの不具合の候補) <数> 件、保留 <数> 件」の行を出す。ID と数のほかの字は出さない)
// 終了コード: 0 は数えられた、1 は 5 つの値のどれでもない値の行がある(その行の ID を標準エラーに出す)、2 は呼び出しの誤りか、ファイルを読めないか、表か列がない。0 でないときは中止し、標準エラーに「理由: 」の行と「ユーザーが次にすること: 」の行を出す
import fs from 'node:fs';
import path from 'node:path';

const RESULT = '結果(合格、不合格、保留)';
// 結果の値は、write-results-md.mjs が書く 5 つの形だけとする。
const VALUES = ['合格', '不合格(アプリの不具合の候補)', '保留(テストケースの修正の提案がある)', '保留(設計書への質問がある)', '保留(テストケースの修正の提案がある、設計書への質問がある)'];
const [file, ...extra] = process.argv.slice(2);
// 中止するときは、誤りの行のあとに、理由とユーザーが次にすることの 2 行を標準エラーに出す。結果のファイルのパスは、引数の値で埋める。
const abortLines = (first) => {
  const at = file ? ` \`${path.resolve(file)}\` ` : '';
  console.error(`理由: 結果のファイル${at}の列「${RESULT}」の値ごとの行の数を数えられない(${first})。`);
  console.error(`ユーザーが次にすること: 結果のファイル${at}の列「${RESULT}」の値を確かめてから、もう一度依頼する。`);
};
const stop = (m, fix) => { console.error(`${m}。直し方: ${fix}`); abortLines(m); process.exit(2); };
if (!file || extra.length > 0) stop('呼び出しの誤り: 引数が <結果のファイルのパス> の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/count-result-values.mjs" "<結果のファイルのパス>" の形で実行する');
let text;
try { text = fs.readFileSync(file, 'utf8'); } catch { stop(`${file} を読めない`, 'step 6-1 の標準出力の 1 行目の結果のファイルのパスを渡す'); }

// 行を、エスケープしていない | で区切る。
const cells = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
const lines = text.split(/\r?\n/);
let fence = false;
let table = null;
for (let i = 0; i < lines.length && !table; i++) {
  // コードの囲みの中の表を数えないため、囲みの始まりと終わりの行で、囲みの中かを切り替える。
  if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
  // 表の始まりを、次の行が区切りの行(縦棒、横棒、コロンだけの行)であることで見分けるため。
  if (fence || !lines[i].trim().startsWith('|') || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) continue;
  const rows = [];
  for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) rows.push(cells(lines[j]));
  table = { cols: cells(lines[i]), rows };
}
if (!table) stop(`${file} に表がない`, 'step 6-1 の write-results-md.mjs で結果のファイルを書き直す');
const id = table.cols.indexOf('ID');
const rc = table.cols.indexOf(RESULT);
if (id < 0 || rc < 0) stop(`${file} の最初の表に、列「ID」か「${RESULT}」がない`, 'step 6-1 の write-results-md.mjs で結果のファイルを書き直す');

const count = Object.fromEntries(VALUES.map((v) => [v, 0]));
const odd = [];
for (const r of table.rows) {
  const v = (r[rc] ?? '').trim();
  if (v in count) count[v]++;
  else odd.push((r[id] ?? '').trim() || '(ID が空)');
}
for (const v of VALUES) console.log(`${v}: ${count[v]} 件`);
// 保留の数は、保留で始まる 3 つの値の和とする(終わりの条件の結果の行は、保留を理由で分けずに出すため)。
const held = VALUES.filter((v) => v.startsWith('保留')).reduce((n, v) => n + count[v], 0);
console.log(`- 結果の件数: 合格 ${count['合格']} 件、不合格(アプリの不具合の候補) ${count['不合格(アプリの不具合の候補)']} 件、保留 ${held} 件`);
if (odd.length) {
  console.error(`列「${RESULT}」が 5 つの値のどれでもない行: ${odd.join('、')}。直し方: step 6-1 の write-results-md.mjs で結果のファイルを書き直す`);
  abortLines(`列「${RESULT}」が 5 つの値のどれでもない行: ${odd.join('、')}`);
  process.exit(1);
}
