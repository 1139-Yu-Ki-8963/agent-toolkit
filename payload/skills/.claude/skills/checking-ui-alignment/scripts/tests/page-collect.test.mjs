#!/usr/bin/env node
// 目的: open-in-e2e.mjs の中の page-collect の関数のテスト。ページの中で動く関数が、外の変数を使わないことと、状態の集め方を確かめる(位置の計測は、見本のアプリを開くテストが確かめる)
// 引数: なし(node --test で実行する)
// 読むもの: ../measure-screens.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { collect, drawLines, readState } from '../measure-screens.mjs';

const page = (extra) => vm.createContext({ document: { title: '受注', body: { innerText: '  受注の \n 一覧 ', querySelectorAll: () => [] }, querySelectorAll: () => [], getElementById: () => null }, location: { pathname: '/orders' }, ...extra });

test('readState は、パスと見出しと本文を、文字にした関数だけで返す', () => {
  const got = vm.runInContext(`(${readState.toString()})()`, page());
  assert.deepEqual({ ...got }, { パス: '/orders', 見出し: '受注', 本文: '受注の 一覧', パスワード欄: false });
});
test('collect は、要素がない画面で、0 件の容器と、書き方の誤ったセレクタの 0 件を返す', () => {
  const ctx = page();
  ctx.document.querySelectorAll = () => { throw new Error('セレクタの誤り'); };
  const got = vm.runInContext(`JSON.stringify((${collect.toString()})(['a[']))`, ctx);
  assert.deepEqual(JSON.parse(got), { 容器: [], 解いたセレクタ: { 'a[': [] } });
});
test('drawLines は、右にはみ出す札を、項目の左に置く', () => {
  const made = [];
  const node = () => { const n = { style: {}, append: (x) => made.push(x) }; return n; };
  const ctx = page({});
  ctx.document.createElement = node;
  ctx.document.body.append = () => {};
  const area = { l: 0, r: 100, t: 0, b: 20 };
  vm.runInContext(`(${drawLines.toString()})(${JSON.stringify({ area, lines: [], marks: [{ 四角: { l: 80, r: 95, t: 0, b: 20 }, 番号: '+6px' }] })})`, ctx);
  assert.match(made.find((x) => x.textContent === '+6px').style.cssText, /left:42px/);
});
