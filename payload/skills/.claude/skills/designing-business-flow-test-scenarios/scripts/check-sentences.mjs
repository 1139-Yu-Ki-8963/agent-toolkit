#!/usr/bin/env node
// 目的: シナリオの案かシナリオの JSON の欄「シナリオ」の各件のシナリオ文と欄「要素」が、references/シナリオ文の書き方.json の決まりに合うかを確かめる
// 引数: <シナリオの案かシナリオの JSON のパス> [<工程(結合か総合)>](工程は、欄「工程」がないシナリオの案で渡す)
// 読むもの: 引数のファイル、references/シナリオ文の書き方.json
// 書くもの: なし(合格の 1 行を標準出力に、外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 は全件合格。1 は外れがある。2 は引数の誤りか、ファイルを読めないか、工程が分からない
import fs from 'node:fs';
import { checkSentence } from './sentences.mjs';

const [file, stageArg] = process.argv.slice(2);
if (!file) {
  console.error('使い方: check-sentences.mjs <シナリオの案かシナリオの JSON のパス> [<結合か総合>]');
  process.exit(2);
}
let data;
try {
  data = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`ファイルを読めない: ${file}(${e.message})`);
  process.exit(2);
}
const stage = stageArg || data?.工程;
if (stage !== '結合' && stage !== '総合') {
  console.error('工程が分からない。第 2 引数に「結合」か「総合」を渡す');
  process.exit(2);
}
const list = Array.isArray(data?.シナリオ) ? data.シナリオ : [];
let bad = 0;
for (const sc of list) {
  for (const v of checkSentence(sc?.シナリオ文 ?? '', sc ?? {}, stage)) {
    bad += 1;
    console.error(`シナリオ「${sc?.名前}」: ${v.内容}。直し方: ${v.直し方}`);
  }
}
if (bad > 0) process.exit(1);
console.log(`シナリオ文の確かめに合った(${list.length} 件)。`);
