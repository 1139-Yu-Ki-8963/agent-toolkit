#!/usr/bin/env node
// 目的: 出力先のフォルダごとに決まる、OS の一時フォルダの中間成果物のパスを、種類ごとに 1 つ出す。同じ出力先のフォルダと同じ種類なら同じパスになり、出力先のフォルダが違えば別のパスになる。
// 引数: "<出力先のフォルダ>" 空欄 "<step の番号>-<空欄の名前>" | 指摘の材料 | 部分 "<部分の番号>" | 画像
// 読むもの: なし(パスの文字だけを作る)
// 書くもの: なし(パスを標準出力に出す)
// 終了コード: 0 はパスを出した。2 は引数の誤り
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const [dir, kind, extra] = process.argv.slice(2);
const need = { 空欄: true, 部分: true, 指摘の材料: false, 画像: false };
if (!dir || !(kind in need) || (need[kind] && !extra) || (!need[kind] && extra !== undefined)) {
  console.error('理由: 引数が決まった形でない。');
  console.error('ユーザーが次にすること: node scripts/make-temp-path.mjs "<出力先のフォルダ>" 空欄 "<step の番号>-<空欄の名前>"、指摘の材料、部分 "<部分の番号>"、画像のどれかの形で実行する。');
  process.exit(2);
}
const d = path.resolve(dir);
// 出力先の印: 末尾の 2 つのフォルダの名前と、絶対パスの sha1 の先頭 8 文字(出力先が違う実行を別のパスにするため)
const mark = `${path.basename(path.dirname(d))}-${path.basename(d)}-${crypto.createHash('sha1').update(d).digest('hex').slice(0, 8)}`;
const names = {
  空欄: `委任の指示文の空欄の${extra}-${mark}.md`,
  指摘の材料: `テストベースへの指摘の材料-${mark}.json`,
  部分: `テストケースの部分-${mark}-${extra}.json`,
  画像: `テスト仕様書の画像-${mark}`,
};
console.log(path.join(os.tmpdir(), names[kind]));
