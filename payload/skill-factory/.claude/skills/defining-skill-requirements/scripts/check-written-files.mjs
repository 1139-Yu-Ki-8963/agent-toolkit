#!/usr/bin/env node
// 目的: 一時フォルダの書く中身/ の下のすべてのファイルが、要件定義書の出力先のフォルダの同じ相対パスのファイルと 1 字も違わないかを確かめる。ファイルを書くツールで書いた最終出力が、書く中身のとおりかを見る(step 5-5、6-6、7-6、9-5、9-10、9-13)
// 引数: "<一時フォルダのパス>/書く中身" "<要件定義書の出力先のフォルダ>"
// 読むもの: <一時フォルダのパス>/書く中身/ の下のすべてのファイルと、<要件定義書の出力先のフォルダ> の下の同じ相対パスのファイル
// 書くもの: なし(違うファイルを標準エラーに出す)
// 終了コード: 0 はすべて同じか、書く中身が 0 件。1 は書く中身/ がないか、ないファイルか違うファイルがある。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [src, folder, ...extra] = process.argv.slice(2);
if (!src || !folder || extra.length > 0) {
  stop(2, 'check-written-files.mjs の引数が、一時フォルダの書く中身のフォルダと要件定義書の出力先のフォルダの 2 つでない。', 'スキルの step のとおりに引数を渡して、もう一度実行する。');
}
if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) {
  stop(1, `${src} がない。`, 'スキルをもう一度実行する。');
}

// 書く中身/ の下を全階層で集め、相対パスの文字の順に並べて、標準エラーの並びを毎回同じにする
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const full = path.join(dir, e.name);
  return e.isDirectory() ? walk(full) : [full];
});
const rels = walk(src).map((f) => path.relative(src, f).split(path.sep).join('/')).sort();
const bad = [];
for (const rel of rels) {
  const written = path.join(folder, rel);
  // Buffer の比べ方は、行末の改行と空白も含めて 1 バイトずつ比べる
  if (!fs.existsSync(written) || !fs.readFileSync(written).equals(fs.readFileSync(path.join(src, rel)))) {
    bad.push(`${folder.replace(/\/+$/, '')}/${rel}`);
  }
}
if (bad.length > 0) {
  stop(1, `ファイルを書くツールで書いたファイルが、一時フォルダの書く中身と違うか、ない(${bad.join('、')})。`, 'スキルをもう一度実行する。聞き取りの記録があるときは、続きから始まる。');
}
