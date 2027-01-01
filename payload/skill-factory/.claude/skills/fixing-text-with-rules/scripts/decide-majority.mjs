#!/usr/bin/env node
// 目的: 3 人の判定者の返り値から、指摘ごとに、2 人以上が「違反」としたかを決め、対象の外の指摘を合わせた多数の判定を書く
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の 判定に渡す指摘の一覧.json と、判定に渡す指摘が 1 件以上のときは 判定者の返り値-1.md から 判定者の返り値-3.md
// 書くもの: <一時フォルダのパス>/多数の判定.json
// 終了コード: 0 は書いた。1 は中止(ファイルを読めないか、返り値が決めた形でない)。2 は引数の誤り
import path from 'node:path';
import { argsOf, stop, shown, readJson, readText, writeJson, tableOf } from './common.mjs';

const [tmp] = argsOf(['一時フォルダのパス']);
const { 判定に渡す指摘の一覧: give, 対象の外の指摘の一覧: outside } = readJson(tmp, '判定に渡す指摘の一覧.json');
const verdictsOf = (n) => {
  const file = path.join(tmp, `判定者の返り値-${n}.md`);
  const rows = tableOf(readText(file), ['番号', '判定', '理由']);
  const map = new Map((rows ?? []).map(([no, verdict, why]) => [no, { verdict, why }]));
  if (!rows || rows.length !== give.length || give.some((f) => !['違反', '違反でない'].includes(map.get(f.番号)?.verdict))) stop(1, `${shown(file)} が、指摘の番号ごとに 1 行の、列「番号」「判定」「理由」の表でない。`, 'もう一度実行する。');
  return map;
};
const judges = give.length === 0 ? [] : [1, 2, 3].map(verdictsOf);
const decided = give.map((f) => {
  const three = judges.map((m) => m.get(f.番号));
  const yes = three.filter((v) => v.verdict === '違反').length >= 2;
  return { ...f, 判定: yes ? '違反' : '違反でない', 理由: three.map((v) => v.why).join('／') };
});
const all = [...decided, ...outside.map((f) => ({ ...f, 判定: '対象の外' }))].sort((a, b) => Number(a.番号) - Number(b.番号));
writeJson(tmp, '多数の判定.json', { 多数の判定: all });
console.log(`違反: ${decided.filter((f) => f.判定 === '違反').length} 件、違反でない: ${decided.filter((f) => f.判定 !== '違反').length} 件、対象の外: ${outside.length} 件`);
