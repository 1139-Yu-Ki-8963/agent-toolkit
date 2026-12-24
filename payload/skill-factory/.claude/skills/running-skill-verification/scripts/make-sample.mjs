#!/usr/bin/env node
// 目的: 架空の回の記録から、検証の報告の HTML の見本と、回の結果の表示の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: assets/ の skill-output.css と skill-output-theme.js と 検証の報告の型.html
// 書くもの: <見本のフォルダ>/検証の報告.html と 回の結果.txt
// 終了コード: 0 は書いた。1 は中止(書けない)。2 は引数の誤り
import path from 'node:path';
import { answerList, emptyState, stageKey, usage, writeText } from './plan.mjs';
import { readCss, renderReport, runResultText } from './report.mjs';

const out = process.argv[2];
if (!out) usage('node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。');
const key = stageKey('1', ['sample-listing']);
const plan = {
  段階: [{ キー: key, 段階: '1', skill: ['sample-listing'], 範囲: '画面 1 つ' }],
  条件: [
    { 番号: '1', キー: key, 期待値: 'skillが呼ばれた', 決まり方: '機械' },
    { 番号: '2', キー: key, 期待値: '一覧が 1 行を持つ', 決まり方: '機械' },
  ],
};
const run = (番号, 有効, second) => ({
  番号, キー: key, 段階: '1', skill: ['sample-listing'], 有効,
  結果: { 条件: answerList(番号, { 1: 'はい', 2: second }), 止まりの外れ: [] },
});
const record = (code) => ({ 根拠: { 1: '会話の記録に呼んだ行がある', 2: '終了コード ' + code }, 手順と違う動き: [], 写しの確かめ: { 外れ: [], 禁止語の確かめ: 'した' } });
const state = {
  ...emptyState(),
  回: [run(1, false, 'いいえ'), run(2, true, 'はい')],
  直し: [{ 回: 1, 原因: [{ 番号: '2', 原因: 'skill' }], 直し: [{ ファイル: 'sample-listing/SKILL.md', 前の文: '画面を数える。', 後の文: '画面の一覧のスクリプトを実行する。', 理由: '数え方が実行ごとに変わるため' }] }],
};
writeText(path.join(out, '検証の報告.html'), renderReport(plan, state, readCss(), { 1: record(1), 2: record(0) }));
const files = ['runs/2/採点.json', '状態.json'].map((name) => '- 書いたファイル: 検証/' + name + '\n').join('');
writeText(path.join(out, '回の結果.txt'), runResultText({ 番号: 2, ...plan.段階[0] }, { 合否: '合格', 外れ: [], 手順と違う動き: [], 流す回数: 1 }, files));
