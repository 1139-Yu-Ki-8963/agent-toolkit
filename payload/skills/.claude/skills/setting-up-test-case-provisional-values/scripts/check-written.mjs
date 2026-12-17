#!/usr/bin/env node
// 目的: 書く中身のフォルダの下のすべてのファイルが、出力先のフォルダの同じ相対パスのファイルと 1 字も違わないかを確かめる(step 7-3)
// 引数: "<書く中身のフォルダ>" "<出力先のフォルダ>"
// 読むもの: <書く中身のフォルダ> の下の全階層のファイル、<出力先のフォルダ> の下の同じ相対パスのファイル
// 書くもの: なし。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべてのファイルが同じ中身。1 は中身が違うかないファイルがある。2 は引数の誤りか、書く中身のフォルダを読めない
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};
const [draftDir, outDir] = process.argv.slice(2);
if (!draftDir || !outDir || process.argv.length !== 4) {
  stop(2, '引数が 2 個でない。', 'node "<SKILL.md があるフォルダ>/scripts/check-written.mjs" "<書く中身のフォルダ>" "<出力先のフォルダ>" の形で、もう一度実行する。');
}
const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
});
let drafts;
try { drafts = walk(draftDir).sort(); } catch (e) {
  stop(2, `書く中身のフォルダ ${draftDir} を読めない(${e.code ?? e.message})。`, 'step 7-1 の書く中身を、このフォルダに書いたかを確かめてから、もう一度実行する。');
}
const read = (file) => { try { return fs.readFileSync(file); } catch { return null; } };
const differ = drafts.filter((rel) => {
  const now = read(path.join(outDir, rel));
  return now === null || !now.equals(fs.readFileSync(path.join(draftDir, rel)));
});
if (differ.length > 0) {
  const list = differ.map((rel) => `${outDir.replace(/\/$/, '')}/${rel}`).join('、');
  stop(1, `${list} が、書く中身のフォルダの中身と違うか、ない。`, '書く中身のフォルダのファイルの全文を、ファイルを書くツールでそのまま書いたかを確かめてから、もう一度実行する。');
}
