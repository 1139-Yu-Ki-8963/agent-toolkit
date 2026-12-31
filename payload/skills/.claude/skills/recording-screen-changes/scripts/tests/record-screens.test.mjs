#!/usr/bin/env node
// 目的: 依頼の JSON の確かめ、利用者の候補、画面の結果、反映されていない疑いの決め方を、ブラウザなしで確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { candidatesFor, checkRequest, screenResult, suspicion, unplaced } from '../画面の記録.mjs';

test('依頼の JSON の形', () => {
  assert.doesNotThrow(() => checkRequest({ 動作: '前', アプリのリポジトリ: '/a', 画面: [{ パス: '/orders' }] }));
  assert.doesNotThrow(() => checkRequest({ 動作: '後' }));
  assert.doesNotThrow(() => checkRequest({ 動作: '後', 修正の一覧: [{ パス: '/', 修正: ['文', { 番号: 4, 文: 'a', ファイル: ['a.css'] }] }], 画面が決まらない修正: [{ 番号: 7, 文: 'b', ファイル: ['b.css'] }] }));
  for (const r of [{ 動作: '中' }, { 動作: '前', アプリのリポジトリ: 'a', 画面: [{ パス: '/' }] }, { 動作: '前', アプリのリポジトリ: '/a', 画面: [] },
    { 動作: '前', アプリのリポジトリ: '/a', 画面: [{ パス: '//host' }] }, { 動作: '前', アプリのリポジトリ: '/a', 画面: [{ パス: '/' }, { パス: '/' }] },
    { 動作: '後', 修正の一覧: [{ パス: '/' }] }, { 動作: '後', 修正の一覧: [{ パス: '/', 修正: [{ 番号: 0, 文: 'a', ファイル: [] }] }] }, { 動作: '後', 画面が決まらない修正: [{ 文: 'a' }] }]) assert.throws(() => checkRequest(r), /形が違う/);
});

test('形の違う依頼は 2 で終わる', async () => {
  const { Stop } = await import('../画面の記録.mjs');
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
  const same = [{ パス: '/', 結果: '変わらない' }];
  assert.equal(suspicion(same, undefined), true);
  assert.equal(suspicion(same, [{ 修正: [] }]), false);
  assert.equal(suspicion(same, []), false);
  assert.equal(suspicion(same, [{ パス: '/', 修正: ['a'] }]), true);
  assert.equal(suspicion(same, [{ パス: '/other', 修正: ['a'] }]), false, '撮っていない画面の修正だけのときは疑わない');
  assert.equal(suspicion(same, [], ['a']), true, '画面が決まらない修正があるときは疑う');
  assert.equal(suspicion(same, undefined, []), false);
  assert.equal(suspicion([{ 結果: '比べられない' }], undefined), false);
  assert.equal(suspicion([...same, { 結果: '変わった' }], undefined), false);
});

test('撮った画面に当たらない修正を、すべて残す', () => {
  const screens = [{ パス: '/' }];
  assert.deepEqual(unplaced(screens, [{ パス: '/', 修正: ['a'] }], undefined), []);
  assert.deepEqual(unplaced(screens, [{ パス: '/other', 修正: ['a'] }, { パス: '/x', 修正: [] }], ['b']), [{ パス: '/other', 修正: ['a'] }, { パス: null, 修正: ['b'] }]);
  assert.deepEqual(unplaced(screens, undefined, undefined), []);
});
