#!/usr/bin/env node
// 目的: choices.mjs の部品(型のセレクタの当て方、候補にする値のそろえ方、決定の取り出しの結果の振り分け、確かめの印、選択の確かめ)が、決めた入力で決めた値を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の choices.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidateValue, canonical, classOfSentences, fnv, hasType, selectionProblems, sha12 } from '../choices.mjs';

test('型のセレクタは、前後が区切りのときだけ当たる', () => {
  assert.equal(hasType('body .a', ['body']), true);
  assert.equal(hasType('.body-x', ['body']), false);
  assert.equal(hasType('div>h1.title', ['h1']), true);
});

test('候補にする値は、種類ごとの形にそろえ、変数と計算と単位のない大きさは候補にしない', () => {
  assert.equal(candidateValue('色', '#1A5FB4'), '#1A5FB4');
  assert.equal(candidateValue('色', 'red'), null);
  assert.equal(candidateValue('色', 'var(--x)'), null);
  assert.equal(candidateValue('書体', '"Noto Sans JP"'), 'Noto Sans JP');
  assert.equal(candidateValue('文字の大きさ', '16'), null);
  assert.equal(candidateValue('文字の太さ', 'bold'), '700');
  assert.equal(candidateValue('行の高さ', '1.5'), '1.5');
  assert.equal(candidateValue('行の高さ', '150%'), null);
});

test('決まりの取り出しの結果の振り分けは、番号ごとに、規則、入れなかった決まり、決まりでないを返す', () => {
  const m = classOfSentences({ 規則: [{ 番号: [1] }], 入れなかった決まり: [{ 番号: [2, 3] }], 決まりでない: [{ 番号: 4 }] });
  assert.deepEqual([1, 2, 3, 4].map((n) => m.get(n)), ['規則', '入れなかった決まり', '入れなかった決まり', '決まりでない']);
});

test('確かめの印は、キーの並びによらず、版の 12 桁は中身で決まる', () => {
  const a = { 版: 'x', 値: { b: '1', a: '2' }, 部品: {}, 文: {} };
  const b = { 版: 'x', 文: {}, 部品: {}, 値: { a: '2', b: '1' } };
  assert.equal(fnv(canonical(a)), fnv(canonical(b)));
  assert.equal(sha12(Buffer.from('abc')), 'ba7816bf8f01');
});

test('選択の確かめは、候補にない選びと、基本のない部品と、強さの語を持つ文を決まりでないにした選びを挙げる', () => {
  const c = { values: [{ key: 'colors.primary', candidates: [{ id: 'V001', ids: ['V001'], tokens: [{ token: 'colors.primary', value: '#111111', valueId: 'V001' }] }] }], parts: [{ id: 'G001', variants: [{ id: 'C001', build: 'a.x' }, { id: 'C002', build: 'a.y' }] }], sentences: [{ key: '1:1', strong: true }] };
  assert.deepEqual(selectionProblems(c, { 値: { 'colors.primary': ['V001'] }, 部品: { G001: { C001: '基本', C002: '変種' } }, 文: { '1:1': '規則: Colors' } }), []);
  const p = selectionProblems(c, { 値: { 'colors.primary': ['V009'] }, 部品: { G001: { C001: '変種', C002: '変種' } }, 文: { '1:1': '決まりでない: 背景・由来' } }).join();
  assert.match(p, /選び \["V009"\] が、値の id の候補にない/);
  // 値の選びは、値の id の配列で持ち、候補の並びの番号の文字列では持たない。
  assert.match(selectionProblems(c, { 値: { 'colors.primary': '1' }, 部品: { G001: { C001: '基本', C002: '変種' } }, 文: { '1:1': '規則: Colors' } }).join(), /値 colors.primary の選び "1" が、値の id の候補にない/);
  assert.match(p, /基本の作りがない/);
  assert.match(p, /強さの語を持つので/);
});
