#!/usr/bin/env node
// 目的: pick-base-route.js が基本の経路と固有の段を決め、check-scenario-links.js が、テストケースの単位の決まりの外れを挙げることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../pick-base-route.js、../check-scenario-links.js、./scenario-fixtures.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const { check, pickBaseRoute } = require('./呼び方.mjs');
const { scenarioJson, withCases } = require('./scenario-fixtures.js');

const step = (name, type = '処理') => ({ 種類: type, 名前: name });
const sc = (ID, 種類, 業務, names, extra = {}) => Object.assign({ ID, 名前: ID + ' の流れ', 種類, 業務, 区分: '内部結合', 流れ: names.map((n) => step(n)) }, extra);
const targets = (r, id) => r.シナリオ.find((x) => x.ID === id).テストする対象;
const has = (errors, ...words) => assert.ok(errors.some((e) => words.every((w) => e.includes(w))), words.join(' ') + '\n' + errors.join('\n'));

test('基本の経路は、業務ごとの種類「主要」で ID が最も小さいシナリオ。無ければ ID が最も小さいシナリオ', () => {
  const r = pickBaseRoute({ シナリオ: [sc('SC-001', '例外', '受注', ['a']), sc('SC-010', '主要', '受注', ['a']), sc('SC-002', '主要', '受注', ['a']), sc('SC-004', '例外', '返品', ['b']), sc('SC-003', '例外', '返品', ['b'])] });
  assert.deepEqual(r.業務, [{ 業務: '受注', 基本の経路: 'SC-002' }, { 業務: '返品', 基本の経路: 'SC-003' }]);
});

test('固有の業務の手順は、基本の経路に無い業務の手順。同じ固有の業務の手順は ID の小さいシナリオが持ち、業務の手順が残らないシナリオは終わりの状態の 1 件', () => {
  const r = pickBaseRoute({ シナリオ: [sc('SC-001', '主要', '受注', ['受付', '出荷', '受付']), sc('SC-002', '例外', '受注', ['受付', '差戻し']), sc('SC-003', '例外', '受注', ['受付', '差戻し']), sc('SC-004', '例外', '受注', ['受付']), sc('SC-005', '例外', '受注', ['外'], { 区分: '外部結合' })] });
  assert.deepEqual(targets(r, 'SC-001'), ['処理：受付', '処理：出荷']);
  assert.deepEqual(targets(r, 'SC-002'), ['処理：差戻し']);
  assert.deepEqual(targets(r, 'SC-003'), ['終わりの状態：SC-003 の流れ']);
  assert.deepEqual(targets(r, 'SC-004'), ['終わりの状態：SC-004 の流れ']);
  assert.equal(r.シナリオ.length, 4);
});

test('総合: 1 シナリオに 2 件と、条件の値の言葉を持たない期待結果を外れにし、条件を指す仮に決めた点があれば通す', () => {
  const J = withCases('総合');
  J.テストケース.push(Object.assign({}, J.テストケース[0], { ID: 'TC-099' }));
  has(check(J, scenarioJson('総合')), 'TC-099', 'SC-001', '2 件');
  const K = withCases('総合');
  K.テストケース[1].手順 = [{ 手順: '承認する。', 期待結果: '指示が届く。' }];
  has(check(K, scenarioJson('総合')), 'TC-002', '受注の状態', '出荷済み');
  K.節.仮に決めた点.push({ テストベースのどこが読めなかったか: 'SC-002 の条件「受注の状態」で変わる値が書かれていない', 仮に決めた中身: 'なし' });
  assert.deepEqual(check(K, scenarioJson('総合')), []);
});

test('内部結合: 件数が同じでも業務の手順の取り違えを外れにする(固有の業務の手順の抜けと、共通の業務の手順の混入)', () => {
  const J = withCases('結合');
  J.テストケース.find((c) => c.ID === 'TC-012').対象 = '処理：取消 API';
  const e = check(J, scenarioJson('結合'));
  has(e, 'SC-005', '画面：取り消せない旨を伝える表示(仮-2)', '0 件');
  has(e, 'TC-012', 'テストケースにする業務の手順でない');
});

test('外部結合: 正常 1 件、3 種類の期待結果、失敗の扱いを確かめ、無い種類は仮に決めた点で通す', () => {
  const S = scenarioJson('結合');
  S.シナリオ.find((s) => s.ID === 'SC-002').区分 = '外部結合';
  const J = withCases('結合');
  const mine = J.テストケース.filter((c) => c.シナリオ === 'SC-002');
  J.テストケース = J.テストケース.filter((c) => c.シナリオ !== 'SC-002' || c === mine[0]);
  mine[0].手順 = [{ 手順: '承認する。', 期待結果: 'きっかけ: ログに 1 件出る。' }, { 手順: '受信箱を見る。', 期待結果: '画面の外: 渡すデータ: 受注の番号がある。' }];
  const e = check(J, S);
  has(e, '連携先の更新');
  has(e, '失敗の扱い');
  assert.equal(e.length, 2, e.join('\n'));
  J.節.仮に決めた点.push({ テストベースのどこが読めなかったか: 'SC-002 の「連携先の更新」と「失敗の扱い」が書かれていない', 仮に決めた中身: 'なし' });
  assert.deepEqual(check(J, S), []);
});

test('別のシナリオのテストケースと、期待結果の文が全部同じなら外れにする', () => {
  const J = withCases('結合');
  J.テストケース[6].手順 = J.テストケース[2].手順;
  has(check(J, scenarioJson('結合')), 'TC-007', 'TC-003', '全部同じ');
});

// 業務の手順ごとの 12 件を、シナリオごとに流れの 1 件にする
const oneCasePerScenario = (J, S) => pickBaseRoute(S).シナリオ.map((r, i) => {
  const mine = J.テストケース.filter((c) => c.シナリオ === r.ID);
  return { ...mine[0], ID: 'TC-00' + (i + 1), 対象: r.テストする対象[0], テストの種類: 'シナリオテスト(画面の業務の流れ)', 先に行うテストケース: [], 手順: mine.flatMap((c) => c.手順) };
});
const testsOnly = (S) => Object.assign(S, { テストの決めごと: [{ 決めごと: 'テストの種類', 値: 'シナリオテストだけ', 根拠: '定義' }] });

test('欄「済んでいる段」は、対象ごとに、流れの中でその対象より前の業務の手順だけを持つ', () => {
  const r = pickBaseRoute({ シナリオ: [sc('SC-001', '主要', '受注', ['受付', '承認', '出荷']), sc('SC-002', '例外', '受注', ['受付', '差戻し', '通知'])] });
  assert.deepEqual(r.シナリオ[0].済んでいる段, { '処理：受付': [], '処理：承認': ['受付'], '処理：出荷': ['受付', '承認'] });
  assert.deepEqual(r.シナリオ[1].済んでいる段, { '処理：差戻し': ['受付'], '処理：通知': ['受付', '差戻し'] });
});

test('テストの種類が「シナリオテストだけ」のときは、内部結合も 1 シナリオに流れの 1 件になり、インターフェーステストは外れになる', () => {
  const S = testsOnly(scenarioJson('結合'));
  const r = pickBaseRoute(S);
  for (const s of r.シナリオ) {
    assert.equal(s.テストする対象.length, 1);
    assert.equal(s.テストする対象[0], S.シナリオ.find((x) => x.ID === s.ID).流れ.map((d) => d.種類 + '：' + d.名前).join('→'));
    assert.deepEqual(s.済んでいる段[s.テストする対象[0]], []);
  }
  const J = withCases('結合');
  J.テストケース.forEach((c) => { c.テストの種類 = 'インターフェーステスト'; });
  has(check(J, S), 'TC-001', 'インターフェーステスト');
  const K = withCases('結合');
  K.テストケース = oneCasePerScenario(K, S);
  assert.deepEqual(check(K, S), []);
});
