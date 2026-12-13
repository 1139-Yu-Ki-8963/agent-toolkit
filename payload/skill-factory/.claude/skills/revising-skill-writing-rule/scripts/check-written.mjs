#!/usr/bin/env node
// 目的: 実行者がファイルを書くツールで書いた最終出力のファイル(書き換えの結果.json の書く一覧の書く先)が、apply-change.mjs が一時フォルダの中に作った書く中身と 1 バイトも違わないかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/書き換えの結果.json、書く一覧の書く先と中身のファイル
// 書くもの: なし(違うときと中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 はすべて同じ。1 は中止(書く先が中身と違う、読めない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(1);
};

const [tmp] = process.argv.slice(2);
if (!tmp) {
  console.error('引数が足りない。node scripts/check-written.mjs "<一時フォルダのパス>" の形で実行してください。');
  process.exit(2);
}

let list;
try {
  list = JSON.parse(fs.readFileSync(path.join(tmp, '書き換えの結果.json'), 'utf8')).書く一覧;
  if (!Array.isArray(list)) throw new Error('欄「書く一覧」がない');
} catch (e) {
  stop(`${path.join(tmp, '書き換えの結果.json')} を読めない(${e.message.split('\n')[0]})。`, 'step 3-2 から案を作り直してから、もう一度実行する。');
}

const differ = [];
for (const { 書く先: dest, 中身: src } of list) {
  let a; let b;
  try { b = fs.readFileSync(src); } catch { stop(`${src} を読めない。`, '一時フォルダの権限を確かめてから、step 3-2 から案を作り直して、もう一度実行する。'); }
  try { a = fs.readFileSync(dest); } catch { differ.push(dest); continue; }
  if (!a.equals(b)) differ.push(dest);
}
if (differ.length > 0) {
  stop(`${differ.join('、')} の中身が、書く中身と違う。`, '書く中身のとおりに書けなかったファイルを、版の記録(git など)で元に戻してから、もう一度実行する。');
}
console.log(`書く一覧の ${list.length} 件が、書く中身と同じ。`);
