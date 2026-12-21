#!/usr/bin/env node
// 目的: シナリオの案かシナリオの JSON の欄「シナリオ」の各件のシナリオ文が、references/シナリオ文の書き方.json の規則 S01 から S11 に合うかを確かめる
// 引数: <シナリオの案かシナリオの JSON のパス>
// 読むもの: 引数のファイル、references/シナリオ文の書き方.json
// 書くもの: なし(合格の 1 行を標準出力に、外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 は全件合格。1 は外れがある。2 は引数がないか、ファイルを読めない
import fs from 'node:fs';
import { checkSentence } from './sentences.mjs';

const file = process.argv[2];
if (!file) {
  console.error('使い方: check-sentences.mjs <シナリオの案かシナリオの JSON のパス>');
  process.exit(2);
}
let data;
try {
  data = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`ファイルを読めない: ${file}(${e.message})`);
  process.exit(2);
}
const list = Array.isArray(data?.シナリオ) ? data.シナリオ : [];
let bad = 0;
for (const sc of list) {
  if (typeof sc?.シナリオ文 !== 'string') continue;
  for (const v of checkSentence(sc.シナリオ文, sc)) {
    bad += 1;
    console.error(`シナリオ「${sc.名前}」: 規則 ${v.番号}: ${v.内容}。直し方: ${v.直し方}`);
  }
}
if (bad > 0) process.exit(1);
console.log(`シナリオ文の確かめに合った(${list.length} 件)。`);
