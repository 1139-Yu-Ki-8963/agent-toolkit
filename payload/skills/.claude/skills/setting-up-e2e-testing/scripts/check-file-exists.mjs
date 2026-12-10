#!/usr/bin/env node
// 目的: secrets/ の下のファイルのように、中身を読んではいけないファイルが、あるかだけを確かめる。
// 引数: "<ファイルのパス>"
// 読むもの: なし(ファイルを開かず、あるかだけを見る)
// 書くもの: なし
// 終了コード: 0 はある。1 はない。2 は呼び出しの誤り
import fs from 'node:fs';

const [file] = process.argv.slice(2);
if (!file) {
  console.error('理由: 引数が足りない。');
  console.error('ユーザーが次にすること: node scripts/check-file-exists.mjs "<ファイルのパス>" の形で実行する。');
  process.exit(2);
}
process.exit(fs.existsSync(file) ? 0 : 1);
