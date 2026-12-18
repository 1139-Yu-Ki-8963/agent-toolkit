#!/usr/bin/env node
// 目的: write-html.mjs が書いたシナリオの HTML が、書く先のパスにあり、空でなく、HTML の文書の宣言で始まることを確かめる。
// 引数: "<シナリオの HTML のパス>"
// 読むもの: 引数の HTML
// 書くもの: なし(問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は HTML がないか、空か、HTML の文書の宣言で始まらない。2 は引数の誤り
import fs from 'node:fs';

const file = process.argv[2];
if (process.argv.length !== 3 || !file) {
  process.stderr.write('理由: 引数が、node check-html-written.mjs <シナリオの HTML のパス> の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
  process.exit(2);
}
let text = '';
try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
  process.stderr.write(`理由: ${file} を読めない(${e.code || e.message})\nユーザーが次にすること: step 5-5 のスクリプトが HTML を書いたかと、出力先のフォルダの権限を確かめてから、もう一度実行する\n`);
  process.exit(1);
}
// HTML の文書の宣言は、大文字小文字を区別せずに「<!doctype html」で始まる
if (!/^\s*<!doctype html/i.test(text)) {
  process.stderr.write(`理由: ${file} が空か、HTML の文書の宣言で始まらない\nユーザーが次にすること: シナリオの JSON の形を確かめてから、step 5-5 をもう一度実行する\n`);
  process.exit(1);
}
process.stdout.write(`問題なし: ${file}\n`);
