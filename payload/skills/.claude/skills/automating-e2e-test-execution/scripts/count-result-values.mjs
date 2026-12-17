#!/usr/bin/env node
// 目的: 結果入りのテストケースの JSON(cases/<工程>/テストケース-結果-<番号>.json)の、欄「結果」の値ごとの行の数を数え、終わりの条件の結果の行「- 結果の件数: …」を作る(step 7-9)
// 引数: "<結果入りのテストケースの JSON のパス>"
// 読むもの: 結果入りのテストケースの JSON の、欄「テストケース」の、欄「ID」と欄「結果」の欄「結果」だけ
// 書くもの: なし(標準出力に、結果の値ごとの「<値>: <数> 件」の行と、「- 結果の件数: 合格 <数> 件、不合格(アプリの不具合の候補) <数> 件、保留 <数> 件」の行を出す。ID と数のほかの字は出さない)
// 終了コード: 0 は数えられた、1 は結果が「実行前」のままの行か、4 つの値のどれでもない値の行がある(その行の ID を標準エラーに出す)、2 は呼び出しの誤りか、ファイルを読めないか、欄がない。0 でないときは中止し、標準エラーに「理由: 」の行と「ユーザーが次にすること: 」の行を出す
import fs from 'node:fs';
import path from 'node:path';

const VALUES = ['合格', '不合格', '保留'];
const [file, ...extra] = process.argv.slice(2);
// 中止するときは、誤りの行のあとに、理由とユーザーが次にすることの 2 行を標準エラーに出す。JSON のパスは、引数の値で埋める。
const abortLines = (first) => {
  const at = file ? ` \`${path.resolve(file)}\` ` : '';
  console.error(`理由: 結果入りのテストケースの JSON${at}の欄「結果」の値ごとの行の数を数えられない(${first})。`);
  console.error(`ユーザーが次にすること: 結果入りのテストケースの JSON${at}の欄「結果」の値を確かめてから、もう一度依頼する。`);
};
const stop = (m, fix) => { console.error(`${m}。直し方: ${fix}`); abortLines(m); process.exit(2); };
if (!file || extra.length > 0) stop('呼び出しの誤り: 引数が <結果入りのテストケースの JSON のパス> の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/count-result-values.mjs" "<結果入りのテストケースの JSON のパス>" の形で実行する');
let obj;
try { obj = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { stop(`${file} を JSON として読めない`, 'step 6-1 の標準出力の 1 行目の結果入りのテストケースの JSON のパスを渡す'); }
if (!Array.isArray(obj?.テストケース)) stop(`${file} に、欄「テストケース」の配列がない`, 'step 6-1 の build-results-json.mjs で結果入りのテストケースの JSON を書き直す');

const count = Object.fromEntries(VALUES.map((v) => [v, 0]));
const odd = [];
for (const c of obj.テストケース) {
  const v = c?.結果?.結果;
  if (VALUES.includes(v)) count[v]++;
  else odd.push(`${String(c?.ID ?? '(ID なし)')}(${JSON.stringify(v)})`);
}
for (const v of VALUES) console.log(`${v}: ${count[v]} 件`);
console.log(`- 結果の件数: 合格 ${count['合格']} 件、不合格(アプリの不具合の候補) ${count['不合格']} 件、保留 ${count['保留']} 件`);
if (odd.length) {
  console.error(`欄「結果」が 合格、不合格、保留 のどれでもない行(実行前を含む): ${odd.join('、')}。直し方: step 6-1 の build-results-json.mjs で結果入りのテストケースの JSON を書き直す`);
  abortLines(`欄「結果」が 合格、不合格、保留 のどれでもない行: ${odd.join('、')}`);
  process.exit(1);
}
