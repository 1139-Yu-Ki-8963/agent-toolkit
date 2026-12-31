#!/usr/bin/env node
// 目的: open-in-e2e.mjs の中の find-lines の関数のテスト。基準の線の決め方と、px の境目を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../measure-screens.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { findCandidates } from '../measure-screens.mjs';

const box = (l, r = l + 50, t = 0) => ({ l, r, t, b: t + 20 });
const item = (name, l, more = {}) => ({ セレクタ: name, タグ: 'li', クラス: [], 文字: name, 中身: box(l), 箱: null, 四角: box(0, 200), 列: [], ...more });
const column = (sel, lefts, more = {}) => ({ セレクタ: sel, タグ: 'ul', クラス: [], 文字: '', 並び: '縦', 親: 'main', 四角: { l: 0, r: 200, t: 0, b: 200 }, 項目: lefts.map((l, i) => item(`${sel}-${i}`, l)), ...more });

test('半分を超える項目が乗る線から 2px 以上離れた項目を、ずれとする', () => {
  const r = findCandidates([column('a', [10, 10, 10, 15])]);
  assert.deepEqual(r.候補.map((c) => [c.種類, c.項目.セレクタ, c.px, c.線]), [['ずれ', 'a-3', 5, 10]]);
});
test('1px 以下は合格、1px を超えて 2px 未満は参考とする', () => {
  const r = findCandidates([column('a', [9.5, 10, 10, 11.5])]);
  assert.deepEqual(r.候補.map((c) => [c.種類, c.項目.セレクタ]), [['参考', 'a-3']]);
});
test('線が 1 本に決まらない組は、案を持つ「決めてほしい線」とする', () => {
  const r = findCandidates([column('a', [10, 10, 30, 30])]);
  assert.equal(r.候補[0].種類, '決めてほしい線');
  assert.deepEqual(r.候補[0].候補の線.map((l) => l.px), [10, 30]);
});
test('同じ数に分かれた組は、隣の容器と共有する線を使う', () => {
  const r = findCandidates([column('a', [10, 10, 30, 30]), column('b', [30, 30, 30])]);
  assert.deepEqual(r.線.find((l) => l.容器 === 'a'), { 容器: 'a', 組: '行の始まり', 位置: '左端', 値: 30, 根拠: '隣の容器と共有する線', 合う数: 2, 項目の数: 4 });
});
test('DESIGN.md の線は、多数の線より先に使い、前の一覧の線は、DESIGN.md の線より先に使う', () => {
  const entry = { DESIGNの線: [{ 容器の一覧: ['a'], 組: '行の始まり', 位置: '左端', px: 15 }] };
  assert.equal(findCandidates([column('a', [10, 10, 10, 15])], entry).候補.length, 3);
  const saved = new Map([['a|行の始まり|左端', { 値: 10, 根拠: '前の線', 合う数: null }]]);
  assert.deepEqual(findCandidates([column('a', [10, 10, 10, 15])], entry, saved).候補.map((c) => c.項目.セレクタ), ['a-3']);
});
test('見出しは線を決める項目に数えず、入れ子の行は別の組にする', () => {
  const entry = { 見出し: [{ セレクタ一覧: ['a-0'] }], 入れ子: [{ セレクタ一覧: ['a-4'] }] };
  const r = findCandidates([column('a', [40, 10, 10, 10, 30])], entry);
  assert.deepEqual(r.候補.map((c) => [c.項目.セレクタ, c.px]), [['a-0', 30]]);
});
test('箱の端が線に合う項目は、中身の端が離れていても、ずれとしない', () => {
  const a = column('a', [10, 10, 10, 22]);
  a.項目[3].箱 = box(10, 90);
  assert.equal(findCandidates([a]).候補.length, 0);
});
test('上部の帯は、上端がそろっていても、上下の中心の線で比べる', () => {
  const bar = column('a', [0, 60, 120], { 並び: '横' });
  bar.項目[2].中身 = { l: 120, r: 170, t: 0, b: 40 };
  assert.equal(findCandidates([bar]).候補.length, 0);
  assert.deepEqual(findCandidates([bar], { 上部の帯: [{ セレクタ一覧: ['a'] }] }).候補.map((c) => [c.位置, c.px]), [['上下の中心', 10]]);
});
