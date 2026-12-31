#!/usr/bin/env node
// 目的: 部品を集める関数が、文字列にして画面に渡せる形で、関数の外の値を使わないことを確かめる。集めた中身は pipeline.test.mjs が実際のブラウザで確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { collectParts } from '../画面の記録.mjs';

test('文字列から作り直した関数が、何もない画面で空の一覧を返す', () => {
  const context = { document: { createElement: () => ({ getContext: () => ({}) }), body: { localName: 'body', matches: () => false } }, getComputedStyle: () => ({ display: 'none', opacity: '1' }) };
  const run = vm.runInNewContext(`(${String(collectParts)})`, context);
  assert.equal(run({ masks: ['#a'], maxHeight: 4000 }).length, 0);
});
