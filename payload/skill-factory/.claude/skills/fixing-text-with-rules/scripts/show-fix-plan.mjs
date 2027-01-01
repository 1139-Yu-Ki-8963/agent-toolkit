#!/usr/bin/env node
// 目的: 仕分けの結果と直しの記録を、承認の質問の前にユーザーに見せる文にする
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の 多数の判定.json、仕分けの結果.json、直しの記録.json
// 書くもの: なし(標準出力に文を出す)
// 終了コード: 0 は出せた。1 はファイルを読めない。2 は引数の誤り
import { argsOf, readJson } from './common.mjs';

const [tmp] = argsOf(['一時フォルダのパス']);
const majority = readJson(tmp, '多数の判定.json').多数の判定;
const sorted = readJson(tmp, '仕分けの結果.json').仕分けの結果;
const { 直し: pairs, 保留に移した対: moved } = readJson(tmp, '直しの記録.json');
const quote = (no) => majority.find((m) => m.番号 === no).引用;
const list = (kind) => sorted.filter((s) => s.種類 === kind).map((s) => `「${quote(s.番号)}」(${s.理由})`).join('、') || 'なし';
console.log([
  '**指摘の仕分けの結果**',
  `- 直す指摘: ${sorted.filter((s) => s.種類 === '直す指摘').length} 件`,
  `- 規約集が決めた語: ${list('規約集が決めた語')}`,
  `- 保留: ${list('保留')}`,
  `- 保留に移した対: ${moved.map((m) => `「${m.前の文}」(${m.理由})`).join('、') || 'なし'}`,
  '',
  '**直しの記録**',
  ...pairs.flatMap((p, i) => ['', `${i + 1}. ${p.ファイル}`, `   - 前の文: ${p.前の文}`, `   - 後の文: ${p.後の文}`, `   - 元: ${p.元 === '同じ原因の箇所' ? p.元 : majority.find((m) => m.番号 === p.元)['ファイル:行']}`]),
].join('\n'));
