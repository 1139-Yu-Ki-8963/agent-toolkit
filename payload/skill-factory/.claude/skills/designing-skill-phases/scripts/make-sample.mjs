#!/usr/bin/env node
// 目的: テストの架空の入力(架空のスキル checking-logs の構成の案の下書き)を見本のフォルダに写して、最終出力の見本(出力先のフォルダと構成の案)を書く。日時と乱数を持たないので、流すたびに同じ中身になる。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトと同じフォルダの tests/見本/構成の案の下書き.md
// 書くもの: <見本のフォルダ>/skills/checking-logs/構成の案.md
// 終了コード: 0 は見本を書いた。1 は見本を書けなかった。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error('理由: make-sample.mjs の引数が、見本のフォルダの 1 つでない。');
  console.error('ユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');
  process.exit(2);
}
const target = path.join(out, 'skills', 'checking-logs', '構成の案.md');
try {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  // 構成の案は、承認された下書きと 1 字も違わないので、下書きの写しがそのまま最終出力の見本になる
  fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'tests', '見本', '構成の案の下書き.md'), target);
} catch (e) {
  console.error(`理由: 見本 ${target} を書けない(${e.code ?? e.message})。`);
  console.error('ユーザーが次にすること: 見本のフォルダに書けるかを確かめてから、もう一度実行する。');
  process.exit(1);
}
