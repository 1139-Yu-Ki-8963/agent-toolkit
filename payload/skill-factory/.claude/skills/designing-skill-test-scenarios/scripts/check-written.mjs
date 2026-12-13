#!/usr/bin/env node
// 目的: step 4-3 で、step 4-2 がファイルを書くツールで書いた書く一覧の 1 件ごとに、書く先の中身が一時フォルダの中の中身と 1 字も違わないかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/書く一覧.json、書く一覧の書く先のファイルと、一時フォルダの中の中身のパスのファイル
// 書くもの: なし(中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 はすべての書く先が一時フォルダの中の中身と一致した。1 は読めないか、一致しない書く先がある。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [tmp, ...extra] = process.argv.slice(2);
if (!tmp || extra.length > 0) stop(2, 'check-written.mjs の引数が、一時フォルダのパス 1 つでない。', 'スキルの step のとおりに引数を渡して、もう一度実行する。');

const listFile = path.join(tmp, '書く一覧.json');
let list;
try {
  list = JSON.parse(fs.readFileSync(listFile, 'utf8'))['書く一覧'];
} catch {
  stop(1, `${listFile} を読めない。`, 'シナリオテストの表を作り直すために、スキルを最初からもう一度実行する。');
}
if (!Array.isArray(list)) stop(1, `${listFile} の欄「書く一覧」が一覧でない。`, 'シナリオテストの表を作り直すために、スキルを最初からもう一度実行する。');
const differ = [];
for (const f of list) {
  let expected;
  try {
    expected = fs.readFileSync(f.中身のパス);
  } catch {
    stop(1, `${f.中身のパス} を読めない。`, 'シナリオテストの表を作り直すために、スキルを最初からもう一度実行する。');
  }
  let written;
  try {
    written = fs.readFileSync(f.書く先);
  } catch {
    differ.push(f.書く先);
    continue;
  }
  // 改行や末尾の空白の違いも見落とさないように、文字でなくバイトの並びで比べる
  if (!written.equals(expected)) differ.push(f.書く先);
}
if (differ.length > 0) stop(1, `${differ.join('、')} の中身が、一時フォルダの中の書く中身と違うか、ない。`, 'そのファイルの権限を確かめてから、もう一度実行する。');
