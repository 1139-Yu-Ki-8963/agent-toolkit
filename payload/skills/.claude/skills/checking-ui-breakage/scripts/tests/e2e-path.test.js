#!/usr/bin/env node
// 目的: e2e-layout.mjs の e2ePath が、定義の置き場を e2e のフォルダの下のパスにすること、山かっこの値を入れること、末尾が /** の置き場をフォルダのパスにすること、定義にない置き場と値がない山かっこで Error を投げることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../共通/scripts/e2e-layout.mjs、../共通/assets/e2e-layout.json
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
// 使い方: node --test scripts/tests/e2e-path.test.js
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { e2ePath } = require('../../../共通/scripts/e2e-layout.mjs');

const E2E = path.join(path.sep, 'sample', 'e2e');

test('山かっこのない置き場は、e2e のフォルダの下のパスにする', () => {
  assert.equal(e2ePath(E2E, 'package.json'), path.join(E2E, 'package.json'));
});

test('山かっこの値を入れる', () => {
  assert.equal(e2ePath(E2E, 'lib/<部品>.ts', { 部品: 'sample' }), path.join(E2E, 'lib', 'sample.ts'));
  assert.equal(e2ePath(E2E, 'cases/<工程>/記録.json', { 工程: '結合' }), path.join(E2E, 'cases', '結合', '記録.json'));
});

test('末尾が /** の置き場は、フォルダのパスにして、末尾に区切りを付ける', () => {
  assert.equal(e2ePath(E2E, 'lib/services/**'), path.join(E2E, 'lib', 'services') + path.sep);
});

test('定義にない置き場は、Error を投げる', () => {
  assert.throws(() => e2ePath(E2E, 'no-such-place.txt'), /assets\/e2e-layout\.json にない/);
});

test('山かっこの値がないときは、Error を投げる', () => {
  assert.throws(() => e2ePath(E2E, 'lib/<部品>.ts', {}), /<部品> の値がない/);
});
