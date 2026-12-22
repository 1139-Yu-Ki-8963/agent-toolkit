#!/usr/bin/env node
// 目的: 見出しの分け方の結果から、範囲の見出しを、本文の行の数の和が 2000 行を超えない束に、業務の資料のパスの順と行の順に切り、束の一覧を JSON に書く。前の回の JSON があるときは、前の回に範囲として読んだ見出しを、束に入れない。
// 引数: "<一時フォルダのパス>" "<前の回の JSON のパス か なし>"
// 読むもの: <一時フォルダのパス>/見出しの分け方.json、前の回の JSON、references/束の一覧の形.schema.json
// 書くもの: <一時フォルダのパス>/束の一覧.json(束ごとに、部分の番号(2 から)と見出しの並び。書いた直後に、形のファイルで確かめる)。標準出力に、束の件数の JSON を出す
// 終了コード: 0 は書けた。1 は読めないか、前の回の JSON がないのに範囲の見出しが 0 件か、書いた JSON が形のファイルに合わない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const LIMIT = 2000; // 1 つの束の本文の行の数の和の上限
const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir, prevPath] = process.argv.slice(2);
if (process.argv.length !== 4 || !dir || !prevPath) die(2, '引数が、node split-bundles.mjs <一時フォルダのパス> <前の回の JSON のパスかなし> の形でない', '引数をこの形にそろえて、もう一度実行する');
const read = (p, what) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return die(1, `${what} ${p} を JSON として読めない(${e.code || e.message})`, 'パスと中身を確かめてから、もう一度実行する'); } };
const split = read(path.join(dir, '見出しの分け方.json'), '見出しの分け方');
// 見出しは、ファイルと名前と、同じ名前の何個目か(行の順。範囲で絞る前の全部の見出しで数える)で見分ける
const startLine = (r) => Number(String(r['行の範囲'] || '0').split('-')[0]);
const keyed = (rows) => {
  const count = new Map();
  return [...rows].sort((a, b) => (a['ファイル'] === b['ファイル'] ? startLine(a) - startLine(b) : 0)).map((r) => {
    const name = `${r['ファイル']}\u0000${r['見出し']}`;
    count.set(name, (count.get(name) || 0) + 1);
    return { row: r, key: `${name}\u0000${count.get(name)}` };
  });
};
const done = new Set();
if (prevPath !== 'なし') {
  const prev = read(prevPath, '前の回の JSON');
  for (const { row, key } of keyed(((prev['節'] || {})['読んだ範囲'] || {})['見出しの分け方'] || [])) if (row['分け方'] === '範囲') done.add(key);
}
const fresh = new Set(keyed(split['見出しの分け方']).filter(({ row, key }) => row['分け方'] === '範囲' && !done.has(key)).map(({ row }) => row));
const targets = split['見出しの分け方'].filter((r) => fresh.has(r)).map((r) => {
  const [a, b] = r['行の範囲'].split('-').map(Number);
  return { ファイル: r['ファイル'], 見出し: r['見出し'], 行の範囲: r['行の範囲'], 行の数: (b || a) - a + 1 };
});
if (targets.length === 0 && prevPath === 'なし') die(1, '範囲の見出しが 0 件で、シナリオを作る材料がない', '業務の資料に業務の流れの見出しがあるかを確かめてから、もう一度頼む');
const bundles = [];
let sum = 0;
for (const t of targets) {
  // 1 つ前の束に足すと上限を超えるときだけ、新しい束を始める(1 つの見出しが上限を超えても、その見出しだけで 1 つの束にする)
  if (bundles.length === 0 || sum + t['行の数'] > LIMIT) { bundles.push({ 部分の番号: bundles.length + 2, 見出し: [] }); sum = 0; }
  bundles[bundles.length - 1]['見出し'].push(t);
  sum += t['行の数'];
}
const listFile = path.join(dir, '束の一覧.json');
fs.writeFileSync(listFile, JSON.stringify(bundles, null, 2) + '\n');
const shape = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '束の一覧の形.schema.json'), listFile);
if (shape.code !== 0) die(shape.code === 2 ? 2 : 1, `書いた ${listFile} が形のファイル 束の一覧の形.schema.json に合わない\n${shape.lines.join('\n')}`, '見出しの分け方の結果の JSON を確かめてから、もう一度実行する');
process.stdout.write(JSON.stringify({ 束の件数: bundles.length, 部分の番号: bundles.map((b) => b['部分の番号']) }) + '\n');
