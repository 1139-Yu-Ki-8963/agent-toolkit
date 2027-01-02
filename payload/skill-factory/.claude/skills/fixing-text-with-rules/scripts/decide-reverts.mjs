#!/usr/bin/env node
// 目的: 査読者が「変わった」とした直しと、2 人のレビュアーがそろって違反を指した直しを、戻す直しにし、残す直しだけを当てた全文を一時フォルダに書く(対象のファイルは書かない。書くのは、step 5-5 で実行者がファイルを書くツールで行う)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の 直しの記録.json、多数の判定.json、書く中身の一覧.json、直す前の写し/、査読者の返り値.md、レビュアーの返り値-1.md、レビュアーの返り値-2.md(レビュアーを起動しなかったときは、2 つともない)
// 書くもの: <一時フォルダのパス> の 戻した結果.json、戻す中身/、戻す中身の一覧.json。標準出力に、書くファイルごとの「書くファイル: <戻す中身のパス> → <書く先のパス>」の行
// 終了コード: 0 は書いた。3 は戻す直しが 0 件。1 は中止。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { argsOf, stop, shown, readJson, readText, writeJson, tableOf, findingsOf, keyOf, placeOf, applyPairs, writeContents, restoreOf } from './common.mjs';

const [tmp] = argsOf(['一時フォルダのパス']);
const pairs = readJson(tmp, '直しの記録.json').直し;
const majority = readJson(tmp, '多数の判定.json').多数の判定;
const next = restoreOf(pairs);
const read = (name) => readText(path.join(tmp, name), next);

const rows = tableOf(read('査読者の返り値.md'), ['番号', '意味', '理由']);
const meaning = new Map((rows ?? []).map(([no, value, why]) => [no, { value, why }]));
if (!rows || rows.length !== pairs.length || pairs.some((_, i) => !['同じ', '変わった'].includes(meaning.get(String(i + 1))?.value))) stop(1, '査読者の返り値が、直しの番号ごとに 1 行の、列「番号」「意味」「理由」の表でない。', next);
const reasons = pairs.map((_, i) => (meaning.get(String(i + 1)).value === '変わった' ? [`意味が変わった: ${meaning.get(String(i + 1)).why}`] : []));

// 2 つともないときは、レビュアーを起動しなかったものとし、結果の表示で「突き合わせ直しをしていない」と伝える
const reviewed = [1, 2].some((n) => fs.existsSync(path.join(tmp, `レビュアーの返り値-${n}.md`)));
const [first, second] = !reviewed ? [[], []] : [1, 2].map((n) => findingsOf(read(`レビュアーの返り値-${n}.md`)) ?? stop(1, `${shown(path.join(tmp, `レビュアーの返り値-${n}.md`))} が、「指摘なし」か、決めた 5 列の表でない。`, next));
const both = new Set(second.map(keyOf));
const agreed = [...new Map(first.filter((f) => both.has(keyOf(f))).map((f) => [keyOf(f), f])).values()];
const added = [];
for (const f of agreed) {
  const hit = pairs.flatMap((p, i) => (p.ファイル === shown(placeOf(f['ファイル:行']).file) && p.後の文.includes(f.引用) ? [i] : []));
  for (const i of hit) reasons[i].push(`新しい違反: ${f.根拠}`);
  if (hit.length === 0 && !majority.some((m) => m.引用 === f.引用 && m.根拠 === f.根拠)) added.push(f);
}
const reverts = pairs.flatMap((p, i) => (reasons[i].length > 0 ? [{ 番号: String(i + 1), ...p, 理由: reasons[i].join('、') }] : []));
writeJson(tmp, '戻した結果.json', { 戻す直しの一覧: reverts, 新しく出た違反の一覧: added, 突き合わせ直し: reviewed });
// 戻す直しがないときは、戻す中身を作らない
if (reverts.length === 0) process.exitCode = 3;
else {
  // 直す前の写しに、残す直しだけを当てる
  const texts = [];
  for (const x of readJson(tmp, '書く中身の一覧.json').書くファイル) {
    const here = pairs.filter((p) => p.ファイル === x.書く先);
    if (!here.some((p) => reasons[pairs.indexOf(p)].length > 0)) continue;
    const r = applyPairs(read(path.join('直す前の写し', path.basename(x.中身))), here.filter((p) => reasons[pairs.indexOf(p)].length === 0));
    if (r.bad) stop(1, `${x.書く先} の前の文「${r.bad.前の文}」を当てられない(${r.why})。`, next);
    texts.push([x.書く先, r.text]);
  }
  writeContents(tmp, '戻す中身', texts);
}
