#!/usr/bin/env node
// 目的: ファイルの行の数を数えて標準出力に 1 つの数で出す。空のファイルは 0、最後の改行は行に数えない。
// 引数: <ファイルのパス>
// 読むもの: 引数のファイル
// 書くもの: なし(行の数を標準出力に出す)
// 終了コード: 0 は数えた。1 はファイルを読めない。2 は引数の誤り
import fs from 'node:fs';

const args = process.argv.slice(2);
if (args.length !== 1) {
  console.error('理由: 引数の数が違う。');
  console.error('ユーザーが次にすること: node scripts/count-file-lines.mjs "<ファイルのパス>" の形で、ファイルのパスを 1 つ渡して実行する。');
  process.exit(2);
}
let text;
try {
  text = fs.readFileSync(args[0], 'utf8');
} catch (e) {
  console.error(`理由: ${args[0]} を読めない(${e.code}).`);
  console.error('ユーザーが次にすること: ファイルのパスと権限を確かめてから、もう一度頼む。');
  process.exit(1);
}
// 改行で区切った数から、最後の改行の後ろの空の 1 つを除くため
console.log(text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0));
