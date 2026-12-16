#!/usr/bin/env node
// 目的: measured-text.js が、崩れの種類ごとの本来の表示の候補と、測った事実から書く文を、決まった形で返すことを確かめる。
// 引数: なし
// 読むもの: ../measured-text.js
// 書くもの: なし
// 終了コード: node --test が決める
// 使い方: node --test measured-text.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EXPECTED, expectedCandidatesOf, actualOf } = require('../measured-text.js');

test('崩れの種類ごとの候補は、空でない文の一覧で、変えても元が変わらない', () => {
  for (const kind of Object.keys(EXPECTED)) {
    const c = expectedCandidatesOf(kind);
    assert.ok(c.length >= 1 && c.every(s => typeof s === 'string' && s.length > 0));
    c.push('x');
    assert.ok(!expectedCandidatesOf(kind).includes('x'));
  }
});

test('知らない種類は、既定の候補を返す', () => {
  assert.deepStrictEqual(expectedCandidatesOf('知らない種類'), ['崩れずに、全文が読める。']);
});

test('測った事実がないときは、実際の表示の文を空にする', () => {
  assert.strictEqual(actualOf({}), '');
  assert.strictEqual(actualOf(null), '');
});
