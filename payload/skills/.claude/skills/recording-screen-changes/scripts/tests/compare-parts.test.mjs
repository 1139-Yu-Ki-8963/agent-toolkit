#!/usr/bin/env node
// 目的: 部品の組の作り方と、変わった部品、消えた部品、増えた部品、つられて変わった部品の分け方と、同じ変更のまとめ方を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { compareParts, pairParts } from '../画面の記録.mjs';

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
// 地の色を持つ「帯」の中に、地の色も枠もないリンクと、その中の図と文字がある画面。x は文字の左の位置。
const nav = (x, more = {}) => [
  part('囲み', '帯', 'body>nav1', [0, 0, more.帯の幅 ?? 260, 200], { 文字: '' }),
  part('リンク', '本', 'body>nav1>a1', [more.リンクの左 ?? 24, 100, x + 112 - 24, 20], { 文字: '' }, { 親: 0, 箱: false }),
  part('画像', '図', 'body>nav1>a1>svg1', [more.リンクの左 ?? 24, 100, 20, 20], { 文字: '' }, { 親: 1 }),
  part('文字', '本', 'body>nav1>a1>span1', [x, 102, 112, 16], {}, { 親: 1, 箱: false }),
  part('文字', '隣', 'body>nav1>p1', [24, 140, more.隣の幅 ?? 100, 16], {}, { 親: 0, 箱: false }),
];
const moves = (r) => r.一覧.filter((c) => c.変更.some((x) => x.項目.endsWith('の位置'))).map((c) => [c.部品, c.変更.map((x) => `${x.項目} ${x.前} → ${x.後}`).join('、')]);

test('その部品だけが動いたときは、位置の変更として一覧に入れる。地の色も枠もない親の幅が中身につられて変わってもよい', () => {
  const r = compareParts(nav(62), nav(56));
  assert.deepEqual(moves(r), [['文字「本」', '左の位置 62 → 56']]);
  assert.deepEqual(r.つられて変わった部品, []);
});

test('囲みの幅、隣の部品の大きさ、部品の増減につられて動いた部品は、つられて変わった部品にする', () => {
  for (const after of [nav(56, { 帯の幅: 240 }), nav(56, { 隣の幅: 80 })]) {
    const r = compareParts(nav(62), after);
    assert.deepEqual(moves(r), []);
    assert.deepEqual(r.つられて変わった部品, ['文字「本」']);
  }
  const added = [...nav(56), part('文字', '新', 'body>nav1>p2', [24, 160, 50, 16], {}, { 親: 0, 箱: false })];
  assert.deepEqual(compareParts(nav(62), added).つられて変わった部品, ['文字「本」']);
  assert.deepEqual(compareParts([...added.slice(0, 3), nav(62)[3], ...added.slice(4)], nav(56)).つられて変わった部品, ['文字「本」']);
});

test('親と中の部品が一緒に動いたときは、親だけを位置の変更にする', () => {
  const r = compareParts(nav(62), nav(56, { リンクの左: 18 }));
  assert.deepEqual(moves(r).map(([name]) => name), ['リンク「本」']);
  assert.deepEqual(r.つられて変わった部品, ['画像「図」', '文字「本」']);
});

test('4 つの値を持つ項目は、変わった辺と角だけを出す。4 つが同じ値から同じ値へ変わったときは、1 行にする', () => {
  const rows = (key, a, b) => compareParts([part('文字', 'い', 'body>p1', [0, 0, 50, 20], { [key]: a })], [part('文字', 'い', 'body>p1', [0, 0, 50, 20], { [key]: b })]).一覧.flatMap((c) => c.変更.map((x) => `${x.項目} ${x.前} → ${x.後}`));
  assert.deepEqual(rows('内側の余白', '0 0 0 3', '0'), ['左の内側の余白 3 → 0']);
  assert.deepEqual(rows('内側の余白', '12', '16'), ['内側の余白 12 → 16']);
  assert.deepEqual(rows('内側の余白', '0', '0 24 0 24'), ['右の内側の余白 0 → 24', '左の内側の余白 0 → 24']);
  assert.deepEqual(rows('角丸', '4', '4 4 0 0'), ['右下の角丸 4 → 0', '左下の角丸 4 → 0']);
  assert.deepEqual(rows('枠の線', 'なし', '0 1 0 0 #dfe4dc'), ['右の枠の線 なし → 1 #dfe4dc']);
  assert.deepEqual(rows('枠の線', '1 #000000(不透明度 50%)', '1 1 2 1 #000000(不透明度 50%)'), ['下の枠の線 1 #000000(不透明度 50%) → 2 #000000(不透明度 50%)']);
  assert.deepEqual(rows('枠の線', '1 #aaaaaa', '1 #bbbbbb'), ['枠の線 1 #aaaaaa → 1 #bbbbbb']);
});
