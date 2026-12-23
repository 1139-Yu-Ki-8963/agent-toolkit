#!/usr/bin/env node
// 目的: 確定した置き場の業務の資料の見出しを、本文の行の数の和が 2000 行を超えない束に、置き場の順に切り、束の一覧を JSON に書く。
// 引数: "<一時フォルダのパス>" "<作業フォルダ>"
// 読むもの: <一時フォルダのパス>/置き場.json、置き場のファイル、references/束の一覧の形.schema.json
// 書くもの: <一時フォルダのパス>/束の一覧.json(束ごとに、部分の番号(2 から)と見出しの並び。書いた直後に、形のファイルで確かめる)。標準出力に、束の件数の JSON を出す
// 終了コード: 0 は書けた。1 は読めないか、業務の資料の見出しが 0 件か、書いた JSON が形のファイルに合わない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { placesToHeadings } from './places-to-headings.mjs';

const LIMIT = 2000; // 1 つの束の本文の行の数の和の上限
const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir, work] = process.argv.slice(2);
if (process.argv.length !== 4 || !dir || !work) die(2, '引数が、node split-bundles.mjs <一時フォルダのパス> <作業フォルダ> の形でない', '引数をこの形にそろえて、もう一度実行する');
let places;
try {
  const got = JSON.parse(fs.readFileSync(path.join(dir, '置き場.json'), 'utf8'));
  places = got['確定した置き場'].filter((p) => !got['テストケースで読む情報']?.includes(p['情報']));
} catch (e) { die(1, `置き場.json を読めない(${e.code || e.message})`, '読む範囲を確定する step を実行してから、もう一度実行する'); }
const { headings, errors } = placesToHeadings(places, work);
if (errors.length) die(1, errors.join(' / '), '読む範囲を確定する step をもう一度実行してから、もう一度実行する');
const targets = headings.filter((h) => h.種類 === '業務の資料').map((h) => {
  const [a, b] = h.行の範囲.split('-').map(Number);
  return { ファイル: h.ファイル, 見出し: h.見出し || '(見出しの前)', 行の範囲: h.行の範囲, 行の数: (b || a) - a + 1 };
});
if (targets.length === 0) die(1, '業務の資料の見出しが 0 件で、シナリオを作る材料がない', '入力の定義の「資料との対応」に、業務の資料を指してから、もう一度頼む');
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
if (shape.code !== 0) die(shape.code === 2 ? 2 : 1, `書いた ${listFile} が形のファイル 束の一覧の形.schema.json に合わない\n${shape.lines.join('\n')}`, '置き場.json を確かめてから、もう一度実行する');
process.stdout.write(JSON.stringify({ 束の件数: bundles.length, 部分の番号: bundles.map((b) => b['部分の番号']) }) + '\n');
