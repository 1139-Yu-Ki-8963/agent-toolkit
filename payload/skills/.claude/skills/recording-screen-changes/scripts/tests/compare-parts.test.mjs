#!/usr/bin/env node
// 目的: 部品の組の作り方と、変わった部品、消えた部品、増えた部品、つられて変わった部品の分け方と、同じ変更のまとめ方を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { compareParts, pairParts } from '../compare-parts.mjs';

const part = (種類, 名前, 道筋, 場所, 値 = {}, more = {}) => ({ 種類, 名前, 道筋, 目印: null, 親: null, 箱: true, 場所, 値: { 文字: 名前, 角丸: '4', ...値 }, ...more });

test('大きさと値の変化を出し、同じ変更は 1 つにまとめる', () => {
  const list = (h, r) => [0, 1].map((i) => part('囲み', `店${i}`, `body>div${i + 1}`, [0, i * 100, 300, h], { 角丸: r }));
  const r = compareParts(list(88, '4'), list(96, '12'));
  assert.equal(r.一覧.length, 1);
  assert.equal(r.一覧[0].場所.length, 2);
  assert.deepEqual(r.一覧[0].変更, [{ 項目: '高さ', 前: '88', 後: '96' }, { 項目: '角丸', 前: '4', 後: '12' }]);
});

test('先頭に行が増えても、名前で組にする。押し下げられた部品は、つられて変わった部品にする', () => {
  const a = [part('文字', 'い', 'body>p1', [0, 0, 50, 20]), part('文字', 'ろ', 'body>p2', [0, 30, 50, 20])];
  const b = [part('文字', '新', 'body>p1', [0, 0, 50, 20]), part('文字', 'い', 'body>p2', [0, 30, 50, 20]), part('文字', 'ろ', 'body>p3', [0, 60, 50, 20])];
  assert.deepEqual([...pairParts(a, b)], [[0, 1], [1, 2]]);
  const r = compareParts(a, b);
  assert.deepEqual(r.一覧.map((c) => [c.種類, c.部品]), [['増えた', '文字「新」']]);
  assert.deepEqual(r.つられて変わった部品, ['文字「い」', '文字「ろ」']);
});

test('中の部品につられて伸びた囲みは、つられて変わった部品にする。理由のない大きさの変化は一覧に入れる', () => {
  const tree = (h, size) => [part('囲み', '外', 'body>div1', [0, 0, 300, h], { 文字: '' }), part('文字', '中', 'body>div1>p1', [0, 0, 50, 20], { 文字の大きさ: size }, { 親: 0 })];
  const r = compareParts(tree(100, 14), tree(110, 20));
  assert.deepEqual(r.一覧.map((c) => c.部品), ['文字「中」']);
  assert.deepEqual(r.つられて変わった部品, ['囲み「外」']);
  assert.deepEqual(compareParts(tree(100, 14), tree(110, 14)).一覧.map((c) => c.部品), ['囲み「外」']);
});

test('囲みごと消えたときは、いちばん外の部品だけを出す。変化がなければ 0 件', () => {
  const a = [part('囲み', '外', 'body>div1', [0, 0, 300, 100]), part('文字', '中', 'body>div1>p1', [0, 0, 50, 20], {}, { 親: 0 })];
  assert.deepEqual(compareParts(a, []).一覧.map((c) => [c.種類, c.部品, c.場所]), [['消えた', '囲み「外」', [{ 前: [0, 0, 300, 100], 後: null }]]]);
  assert.deepEqual(compareParts(a, a), { 一覧: [], つられて変わった部品: [] });
});
