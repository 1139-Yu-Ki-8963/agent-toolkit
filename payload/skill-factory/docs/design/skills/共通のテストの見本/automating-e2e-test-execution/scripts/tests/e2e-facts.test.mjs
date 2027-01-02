#!/usr/bin/env node
// 目的: e2e-facts.mjs の writable が、このスキルが書き換える置き場だけを当て、置き場でないパスと字でないパスを当てないことを確かめる
// 引数: なし
// 読むもの: ../e2e-facts.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import facts, { writable } from '../e2e-facts.mjs';

test('置き場に当たるパス', () => {
  assert.equal(writable('info/準備情報.json'), true);
  // 持ち主がプロジェクトの置き場だけに限ると、スキルが持ち主の置き場は当たらない
  assert.equal(writable('info/準備情報.json', true), false);
});

test('置き場に当たらないパスと壊れた入力', () => {
  for (const file of ['package.json', '../info/準備情報.json', '/info/準備情報.json', '', 5, null]) assert.equal(writable(file), false, String(file));
  assert.deepEqual(facts({}), {});
  // 読めない試しのファイルは、本文を空にする
  assert.deepEqual(facts({ 消す工程: '単体', a: 'work/.e2e/try-files/ない.ts' }), { 試しの本文: { 'work/.e2e/try-files/ない.ts': '' } });
});
