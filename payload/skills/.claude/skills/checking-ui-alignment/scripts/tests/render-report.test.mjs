#!/usr/bin/env node
// 目的: 整列のレポート(assets/整列のレポート.json)のテスト。選ぶ画面、直さないと決めたずれ、画面の文字のエスケープを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../alignment-list.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { listOf, renderReport, resultOf } from '../alignment-list.mjs';

const about = { セレクタ: 'li', タグ: 'li', クラス: [], 文字: '<b>受注</b>' };
const c = { 指紋: 'a'.repeat(64), 種類: 'ずれ', px: 5, 開いた部品: null, 容器: about, 項目: about, 組: '行の始まり', 幅ごと: [{ 幅: 1440, 位置: '左端', 線: 16, 今の位置: 21, px: 5, 根拠: '半分を超える項目が乗る線', 合う数: 4, 項目の数: 5, 候補の線: [], 写真: null }] };
const props = { 画面のパス: '/orders', 利用者: 'jimu', 幅の一覧: [1440, 390], 回: 0, 参考: [], 確かめていない: [] };
const html = (results, more = {}) => renderReport({ list: listOf(results, props), version: 'b'.repeat(64), listPlace: 'e2e/reports/orders.整列の指摘の一覧.json', ...more });

test('画面の文字をエスケープし、一覧の場所と版を選ぶ画面に渡す', () => {
  const text = html([resultOf(1, c, null)]);
  assert.ok(text.includes('&lt;b&gt;受注&lt;/b&gt;') && !text.includes('<b>受注</b>'));
  assert.ok(text.includes('orders.整列の指摘の一覧.json') && text.includes('b'.repeat(64)));
  assert.ok(text.includes('data-fs-item="1"'));
});
test('直さないと決めたずれは、選べない理由を出す', () => {
  const text = html([resultOf(1, c, null)], { skipped: new Map([[c.指紋, '意図した字下げ']]) });
  assert.ok(text.includes('data-fs-locked="1"') && text.includes('意図した字下げ'));
});
test('0 件のときは、選ぶ画面の代わりに、見つからなかったことを出す', () => {
  const text = html([]);
  assert.ok(text.includes('見つかりませんでした') && !text.includes('id="fs-root"'));
});
test('外のファイルを読まない', () => assert.doesNotMatch(html([resultOf(1, c, null)]), /(?:src|href)="https?:/));
