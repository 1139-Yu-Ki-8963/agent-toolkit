#!/usr/bin/env node
// 目的: 架空の回の記録から、検証の報告の HTML の見本と、回の結果の表示の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: assets/skill-output.css
// 書くもの: <見本のフォルダ>/検証の報告.html と 回の結果.txt
// 終了コード: 0 は書いた。1 は中止(書けない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyState, stageKey, usage, writeText } from './plan.mjs';
import { renderReport } from './report.mjs';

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
  番号, キー: key, 段階: '1', skill: ['sample-listing'], 有効, 手順と違う動き: [],
  結果: { 条件: { 1: 'はい', 2: second }, 止まりの外れ: [] },
  根拠: { 1: '会話の記録に呼んだ行がある', 2: second === 'はい' ? '終了コード 0' : '終了コード 1' },
});
const state = {
  ...emptyState(),
  回: [run(1, false, 'いいえ'), run(2, true, 'はい')],
  直し: [{ 回: 1, 原因: [{ 番号: '2', 原因: 'skill' }], 直し: [{ ファイル: 'sample-listing/SKILL.md', 前の文: '画面を数える。', 後の文: '画面の一覧のスクリプトを実行する。', 理由: '数え方が実行ごとに変わるため' }] }],
};
const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'skill-output.css'), 'utf8');
writeText(path.join(out, '検証の報告.html'), renderReport(plan, state, css));
writeText(path.join(out, '回の結果.txt'), ['回の結果', '- 段階: 1(sample-listing)、回 2', '- 範囲: 画面 1 つ', '- 結果: 合格', '- 外れ: なし', '- 手順と違う動き: なし', '- 次にすること: 次の段階を流す', ''].join('\n'));
