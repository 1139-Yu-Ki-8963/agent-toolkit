#!/usr/bin/env node
// 目的: choices.mjs の部品(型のセレクタの当て方、候補にする値のそろえ方、決定の取り出しの結果の振り分け、「確かめの印」、選択の確かめ)が、決めた入力で決めた値を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の choices.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPrevious, candidateValue, canonical, fnv, hasType, kindsByGroup, selectionProblems, sha64, valuesByRole } from '../choices.mjs';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import { fileURLToPath } from 'node:url';

test('型のセレクタは、前後が区切りのときだけ当たる', () => {
  assert.equal(hasType('body .a', ['body']), true);
  assert.equal(hasType('.body-x', ['body']), false);
  assert.equal(hasType('div>h1.title', ['h1']), true);
});

test('候補にする値は、種類ごとの形にそろえ、変数と計算と単位のない大きさは候補にしない', () => {
  assert.equal(candidateValue('色', '#1A5FB4'), '#1A5FB4');
  assert.equal(candidateValue('色', 'red'), null);
  assert.equal(candidateValue('色', 'var(--x)'), null);
  assert.equal(candidateValue('書体', '"Example Sans"'), 'Example Sans');
  assert.equal(candidateValue('文字の大きさ', '16'), null);
  assert.equal(candidateValue('文字の太さ', 'bold'), '700');
  assert.equal(candidateValue('行の高さ', '1.5'), '1.5');
  assert.equal(candidateValue('行の高さ', '150%'), null);
});

test('決まりの取り出しの結果の振り分けは、番号ごとに、規則、入れなかった決まり、決まりでないを返す', () => {
  const m = judgeSync({ rules: fileURLToPath(new URL('../決まり/まとめ.sql/決定の選択の中身.sql', import.meta.url)), inputs: { 候補: { 中身: {} }, 選択: { 中身: {} }, 表: { 中身: {} }, 取り出し: { 中身: { 1: { 規則: [{ 番号: [1] }], 入れなかった決まり: [{ 番号: [2, 3] }], 決まりでない: [{ 番号: 4 }] } } } } }).出す物.振り分け[1];
  assert.deepEqual([1, 2, 3, 4].map((n) => m[n]), ['規則', '入れなかった決まり', '入れなかった決まり', '決まりでない']);
});

test('確かめの印は、キーの並びによらず、版は決定の候補の sha256(64 桁)で決まる', () => {
  const a = { 版: 'x', 値: [{ 値の使いみちのキー: 'b', 値の内容の番号: '1' }], 部品: [], 文: { b: '1', a: '2' } };
  const b = { 版: 'x', 文: { a: '2', b: '1' }, 部品: [], 値: [{ 値の内容の番号: '1', 値の使いみちのキー: 'b' }] };
  assert.equal(fnv(canonical(a)), fnv(canonical(b)));
  assert.equal(sha64(Buffer.from('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

const V1 = 'v-1111111111111111';
const V9 = 'v-9999999999999999';
const G1 = 'g-aaaaaaaaaaaaaaaa';
const P1 = 'p-1111111111111111';
const P2 = 'p-2222222222222222';
const candidates = () => ({ values: [{ key: 'colors.primary', candidates: [{ id: V1, ids: [V1], tokens: [{ token: 'colors.primary', value: '#111111', valueNumber: V1 }] }] }], parts: [{ id: G1, variants: [{ id: P1, build: 'a.x' }, { id: P2, build: 'a.y' }] }], sentences: [{ key: '1:1', strong: true }] });

test('選択の確かめは、候補にない選びと、基本のない部品と、強さの語を持つ文を決まりでないにした選びを挙げる', () => {
  const c = candidates();
  const ok = { 値: [{ 値の使いみちのキー: 'colors.primary', 値の内容の番号: V1 }], 部品: [{ まとまりの内容の番号: G1, 部品の内容の番号: P1, 区分: '基本' }, { まとまりの内容の番号: G1, 部品の内容の番号: P2, 区分: '変種' }], 文: { '1:1': '規則: Colors' } };
  assert.deepEqual(selectionProblems(c, ok), []);
  const p = selectionProblems(c, { 値: [{ 値の使いみちのキー: 'colors.primary', 値の内容の番号: V9 }], 部品: [{ まとまりの内容の番号: G1, 部品の内容の番号: P1, 区分: '変種' }, { まとまりの内容の番号: G1, 部品の内容の番号: P2, 区分: '変種' }], 文: { '1:1': '決まりでない: 背景・由来' } }).join();
  assert.match(p, /選び \["v-9999999999999999"\] が、値の内容の番号の候補にない/);
  assert.match(p, /基本の作りがない/);
  assert.match(p, /強さの語を持つので/);
  // 部品の区分がない作りは、挙げる。
  assert.match(selectionProblems(c, { ...ok, 部品: [{ まとまりの内容の番号: G1, 部品の内容の番号: P1, 区分: '基本' }] }).join(), /作り a.y の区分がない/);
});

test('値と部品の選びは、内容の番号の対応にする', () => {
  const sel = { 値: [{ 値の使いみちのキー: 'rounded', 値の内容の番号: V1 }, { 値の使いみちのキー: 'rounded', 値の内容の番号: V9 }, { 値の使いみちのキー: 'colors.text', 値の内容の番号: V1 }], 部品: [{ まとまりの内容の番号: G1, 部品の内容の番号: P1, 区分: '基本' }] };
  assert.deepEqual([...valuesByRole(sel)], [['rounded', [V1, V9]], ['colors.text', [V1]]]);
  assert.deepEqual([...kindsByGroup(sel).get(G1)], [[P1, '基本']]);
});

test('前の決定の選択は、値と部品を内容の番号で引き継ぎ、文は同じ版のときだけ引き継ぐ', () => {
  const c = () => ({ ...candidates(), values: [{ ...candidates().values[0], initial: V1 }], parts: [{ id: G1, variants: [{ id: P1 }, { id: P2 }], kinds: { [P1]: '基本', [P2]: '変種' } }], sentences: [{ key: '1:1', kind: '決まりでない: 例', strong: false }], conflicts: [] });
  const prev = { 版: 'a'.repeat(64), 値: [], 部品: [{ まとまりの内容の番号: 'g-ffffffffffffffff', 部品の内容の番号: P2, 区分: '基本' }], 文: { '1:1': '規則: Colors' }, 食い違い: {} };
  const other = applyPrevious(c(), prev, 'b'.repeat(64));
  assert.equal(other.values[0].initial, null, '前の選択に値の使いみちがないときは保留');
  assert.deepEqual(other.parts[0].kinds, { [P1]: '基本', [P2]: '基本' }, 'まとまりの番号が変わっても、部品の内容の番号で区分を引き継ぐ');
  assert.equal(other.sentences[0].initial, undefined, '版が違うときは文を引き継がない');
  assert.equal(applyPrevious(c(), prev, 'a'.repeat(64)).sentences[0].initial, '規則: Colors');
  assert.equal(applyPrevious(c(), null, 'x').values[0].initial, V1);
});
