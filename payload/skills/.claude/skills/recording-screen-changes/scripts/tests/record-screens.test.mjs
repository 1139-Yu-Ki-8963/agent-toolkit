#!/usr/bin/env node
// 目的: 依頼の JSON の確かめ、利用者の候補、画面の結果、反映されていない疑いの決め方を、ブラウザなしで確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { candidatesFor, checkRequest, screenResult, suspicion } from '../record-screens.mjs';

test('依頼の JSON の形', () => {
  assert.doesNotThrow(() => checkRequest({ 動作: '前', アプリのリポジトリ: '/a', 画面: [{ パス: '/orders' }] }));
  assert.doesNotThrow(() => checkRequest({ 動作: '後' }));
  for (const r of [{ 動作: '中' }, { 動作: '前', アプリのリポジトリ: 'a', 画面: [{ パス: '/' }] }, { 動作: '前', アプリのリポジトリ: '/a', 画面: [] },
    { 動作: '前', アプリのリポジトリ: '/a', 画面: [{ パス: '//host' }] }, { 動作: '前', アプリのリポジトリ: '/a', 画面: [{ パス: '/' }, { パス: '/' }] },
    { 動作: '後', 修正の一覧: [{ パス: '/' }] }]) assert.throws(() => checkRequest(r), /形が違う/);
});

test('形の違う依頼は 2 で終わる', async () => {
  const { Stop } = await import('../screen-lib.mjs');
  assert.throws(() => checkRequest({ 動作: '中' }), (e) => e instanceof Stop && e.code === 2);
  assert.equal(new Stop('a', 'b').code, 5);
});

test('利用者の候補は、名前か役割で選ぶ', () => {
  const users = [{ name: 'a', role: 'staff' }, { name: 'b', role: 'admin' }];
  assert.deepEqual(candidatesFor({ 利用者の候補: ['admin'] }, users), ['b']);
  assert.deepEqual(candidatesFor({}, users), ['a', 'b']);
  assert.deepEqual(candidatesFor({}, []), ['なし']);
});

test('画面の結果と疑い', () => {
  const w = (...r) => r.map((結果) => ({ 結果 }));
  assert.equal(screenResult(w('比べられない', '変わった')), '変わった');
  assert.equal(screenResult(w('変わらない', '比べられない')), '比べられない');
  assert.equal(screenResult(w('変わらない')), '変わらない');
  const same = [{ 結果: '変わらない' }];
  assert.equal(suspicion(same, undefined), true);
  assert.equal(suspicion(same, [{ 修正: [] }]), false);
  assert.equal(suspicion(same, []), false);
  assert.equal(suspicion([{ 結果: '比べられない' }], undefined), false);
  assert.equal(suspicion([...same, { 結果: '変わった' }], undefined), false);
});
