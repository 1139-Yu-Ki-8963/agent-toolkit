#!/usr/bin/env node
// 目的: check-test-cases-json.js が、トップの `シナリオ` を持つ JSON(テストケースが 0 件)を通し、シナリオの欄の誤り、テストケースの `シナリオ` が指す先の誤り、網羅の `シナリオ` の誤りを外れにすることと、シナリオを持たない JSON ではテストケースの 0 件が外れのままであることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../check-test-cases-json.js、../../scripts/tests/受注の見本/テストケース-結合.json
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { validate } = require('../check-test-cases-json.js');

const skill = path.join(__dirname, '..', '..');
const base = () => JSON.parse(fs.readFileSync(path.join(skill, 'scripts', 'tests', '受注の見本', 'テストケース-結合.json'), 'utf8'));
const has = (errors, text) => assert.ok(errors.some((e) => e.includes(text)), `「${text}」を含む外れがない: ${JSON.stringify(errors)}`);
const oneCase = (sc) => ({
  ID: 'TC-001', 対象: '画面：承認の画面', テスト観点: '承認(機能性 × 機能)', 確かめること: '承認すると、状態が承認済みになる', テスト技法: [],
  前提条件: { 実施する利用者: { 役割: '上長', 仮の番号: [] }, 開始する画面: { 名前: '承認の画面', URL: '/approve', 仮の番号: [] }, 事前のデータ: { 内容: '承認待ちの受注が 1 件ある', 仮の番号: [] } },
  先に行うテストケース: [], 準備: 'なし', 手順: [{ 手順: '承認のボタンを押す。', 期待結果: '「承認済み」が出る。' }],
  結果: { 結果: '実行前', 実際の結果: [], 判定: '', 実施日: '', 実施者: '', 実施した環境: '', 証跡: [], 保留の理由: '', 修正の提案: [] },
  ...(sc ? { シナリオ: sc } : {}),
});

test('見本(シナリオ入りでテストケースが 0 件)は外れなし', () => assert.deepEqual(validate(base()), []));
test('シナリオを持たない JSON では、テストケースが 0 件のとき外れ', () => { const o = base(); delete o['シナリオ']; has(validate(o), 'テストケース: 空の配列'); });
test('シナリオの欄の誤り(ID の形、重複、種類、流れの種類、空の流れ、出典、仮の番号)を外れにする', () => {
  let o = base(); o['シナリオ'][0]['ID'] = 'S-1'; has(validate(o), '形が SC-<番号> でない');
  o = base(); o['シナリオ'][1]['ID'] = o['シナリオ'][0]['ID']; has(validate(o), 'ID が重複している');
  o = base(); o['シナリオ'][0]['種類'] = '通常'; has(validate(o), 'シナリオ[0].種類');
  o = base(); o['シナリオ'][0]['流れ'][0]['種類'] = 'API'; has(validate(o), '流れ[0].種類');
  o = base(); o['シナリオ'][0]['流れ'] = []; has(validate(o), 'シナリオ[0].流れ: 空の配列');
  o = base(); o['シナリオ'][0]['出典'] = []; has(validate(o), 'シナリオ[0].出典: 空の配列');
  o = base(); o['シナリオ'][0]['仮の番号'] = [99]; has(validate(o), '節.仮に決めた点に無い番号: 仮-99');
  o = base(); delete o['シナリオ'][0]['担い手']; has(validate(o), 'シナリオ[0].担い手: 欄がない');
  o = base(); o['シナリオ'][0]['余分'] = 1; has(validate(o), '決まった欄の外の欄');
});
test('テストケースの `シナリオ` は、同じ JSON のシナリオの ID を指すときだけ通る', () => {
  let o = base(); o['テストケース'] = [oneCase('SC-001')]; assert.deepEqual(validate(o), []);
  o = base(); o['テストケース'] = [oneCase('SC-099')]; has(validate(o), 'トップの シナリオ に無い ID');
  o = base(); o['テストケース'] = [oneCase('ABC')]; has(validate(o), '形が SC-<番号> でない');
  o = base(); o['テストケース'] = [oneCase(null)]; assert.deepEqual(validate(o), [], 'シナリオを持たないテストケースも通る');
  o = base(); delete o['シナリオ']; o['テストケース'] = [oneCase('SC-001')]; has(validate(o), 'トップの シナリオ に無い ID');
});
test('網羅の `シナリオ` は、ID の形とトップのシナリオにあることを確かめ、○ はシナリオだけで通る', () => {
  let o = base(); o['節']['網羅'][0]['シナリオ'] = ['SC-099']; has(validate(o), '存在しないシナリオの ID');
  o = base(); o['節']['網羅'].find((r) => r['網羅'] === '×')['シナリオ'] = ['SC-001']; has(validate(o), '網羅が × なのに');
  o = base(); const row = o['節']['網羅'].find((r) => r['網羅'] === '○'); row['テストケース'] = []; assert.deepEqual(validate(o), []);
  o = base(); const r2 = o['節']['網羅'].find((r) => r['網羅'] === '○'); r2['シナリオ'] = []; has(validate(o), '網羅が ○ なのに、テストケースとシナリオが空');
});
test('今回の状態の追加したシナリオと、これまでに振った最大の番号の SC は、形を確かめる', () => {
  let o = base(); o['節']['今回の状態']['追加したシナリオ'] = ['x']; has(validate(o), '追加したシナリオ');
  o = base(); o['節']['今回の状態']['これまでに振った最大の番号']['SC'] = -1; has(validate(o), 'SC');
});
