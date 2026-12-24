#!/usr/bin/env node
// 目的: AI が行の番号と分類だけを書いた分類のファイルから、原文を写して、行の表を作る。分類のない行は外れにする。
// 引数: "<一時フォルダのパス>" "<部分の番号>"
// 読むもの: <一時フォルダのパス>/束-<部分の番号>-行の下書き.json、束-<部分の番号>-行の分類.json(欄 行: {番号, 分類, 分類の欄, 理由} の配列)
// 書くもの: 外れがないときだけ <一時フォルダのパス>/束-<部分の番号>-行の表.json。標準出力に、書いたパスと行の件数の JSON を出す
// 終了コード: 0 は書けた。1 は外れがあるか、ファイルを読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir, nStr] = process.argv.slice(2);
// 部分の番号はファイルの名前に入るので、数字だけを受け取り、別のファイルを指す文字を止める
if (process.argv.length !== 4 || !dir || !/^\d+$/.test(nStr)) die(2, '引数が、node make-rows.mjs <一時フォルダのパス> <部分の番号> の形でない', '引数をこの形にそろえて、もう一度実行する');
const read = (name) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (e) { return die(1, `${name} を JSON として読めない(${e.code || e.message})`, 'ファイルを書いてから、もう一度実行する'); } };
const draft = read(`束-${nStr}-行の下書き.json`)['行'];
const given = read(`束-${nStr}-行の分類.json`);

const errors = [];
const hasClass = (r) => Array.isArray(r['分類']) && r['分類'].length > 0;
// 分類のファイルの欄のうち、行の場所と原文は下書きから写すので、AI が書いた値は使わない
const classOf = ({ 番号, ファイル, 行番号, 原文, ...rest }) => rest;
const byNumber = new Map();
for (const r of given['行'] || []) {
  if (!draft.some((_, i) => i + 1 === r['番号'])) errors.push(`番号 ${r['番号']}: 下書きにない番号である`);
  else if (byNumber.has(r['番号'])) errors.push(`番号 ${r['番号']}: 同じ番号が 2 回ある`);
  byNumber.set(r['番号'], r);
}
const rows = draft.map((d, i) => {
  const r = byNumber.get(i + 1);
  if (!r || !hasClass(r)) errors.push(`番号 ${i + 1}(${d['ファイル']}:${d['行番号']}): 分類がない`);
  return { ファイル: d['ファイル'], 行番号: d['行番号'], 原文: d['原文'], ...classOf(r || {}) };
});
if ((given['足す行'] || []).length > 0) errors.push('欄 足す行 がある: 読むのは下書きの行だけである');
if (errors.length > 0) die(1, `行の分類に外れが ${errors.length} 件ある\n${errors.join('\n')}`, `束-${nStr}-行の分類.json の外れの行を直してから、もう一度実行する`);
const file = path.join(dir, `束-${nStr}-行の表.json`);
fs.writeFileSync(file, JSON.stringify({ 行: rows }, null, 2) + '\n');
process.stdout.write(JSON.stringify({ 書いた: file, 行の件数: rows.length }) + '\n');
