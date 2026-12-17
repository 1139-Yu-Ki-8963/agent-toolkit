#!/usr/bin/env node
// 目的: parse-answer.mjs が、ユーザーのチャットの答えの文から、直す番号、案の番号、直さない番号と理由を読み取り、読めない文と一覧にない番号と、案の番号がない決めてもらう指摘と、理由のない直さない番号を、読めない答えとして返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の parse-answer.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAnswer } from '../parse-answer.mjs';

const items = [
  { number: 1, weight: 'できれば直す', decision_needed: false, options: 0, recommended: null },
  { number: 2, weight: '直す', decision_needed: false, options: 0, recommended: null },
  { number: 3, weight: '直す', decision_needed: true, options: 2, recommended: 2 },
  { number: 9, weight: '直す', decision_needed: true, options: 3, recommended: null },
];

test('「全部直して」は、選べる指摘のすべてを、重さの重い順に直す。決めてもらう指摘は、勧める案で(勧める案がなければ案 1)', () => {
  const r = parseAnswer('全部直して。決めてもらう指摘は、勧める案で', items);
  assert.deepEqual(r.fix, [{ number: 2 }, { number: 3, plan: 2 }, { number: 9, plan: 1 }, { number: 1 }]);
  assert.equal(r.useRec, true);
});

test('「1、3 を直して。9 は案 2」と「4 は直さない(理由)」と全角の数字を読む', () => {
  const r = parseAnswer('１、２ を直して。9 は案 2。3 は直さない(あとで)', items);
  assert.deepEqual(r.fix, [{ number: 2 }, { number: 9, plan: 2 }, { number: 1 }]);
  assert.deepEqual(r.skip, [{ number: 3, reason: 'あとで' }]);
});

test('「決めてもらう指摘は、案 2 で」は、決めてもらう指摘のすべての案の番号にする', () => {
  const r = parseAnswer('3、9 を直して。決めてもらう指摘は、案 2 で', items);
  assert.deepEqual(r.fix.map((x) => x.plan), [2, 2]);
});

test('読めない文、一覧にない番号、案の番号のない決めてもらう指摘、案の数を超える案、理由のない直さない番号は、読めない答えにする', () => {
  assert.equal(parseAnswer('よろしく', items).ok, false);
  const none = parseAnswer('99 を直して', items);
  assert.deepEqual([none.ok, none.unknown], [false, [99]]);
  assert.match(parseAnswer('全部直して', items).bad.join(), /3 は、決めてもらう指摘なので/);
  assert.match(parseAnswer('9 は案 5', items).bad.join(), /9 は案 5/);
  assert.match(parseAnswer('2 は直さない', items).bad.join(), /2 は直さない理由が要る/);
});
