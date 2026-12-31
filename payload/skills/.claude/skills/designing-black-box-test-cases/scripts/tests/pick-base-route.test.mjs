#!/usr/bin/env node
// 目的: scripts/pick-base-route.js が、業務ごとの基本の経路と、シナリオごとの固有の段を決めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../pick-base-route.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { pickBaseRoute } = createRequire(import.meta.url)('./呼び方.mjs');
const d = (名前) => ({ 種類: '画面', 名前 });

test('主要のシナリオを基本の経路にし、ほかのシナリオは固有の段だけを担当する', () => {
  const r = pickBaseRoute({ シナリオ: [
    { ID: 'S2', 名前: '取り消し', 区分: '内部結合', 業務: '受注', 種類: '代替', 流れ: [d('入力'), d('取消')] },
    { ID: 'S1', 名前: '受ける', 区分: '内部結合', 業務: '受注', 種類: '主要', 流れ: [d('入力'), d('確定')] },
  ] });
  assert.deepEqual(r.業務, [{ 業務: '受注', 基本の経路: 'S1' }]);
  assert.deepEqual(r.シナリオ.map((s) => s.テストする対象), [['画面：入力', '画面：確定'], ['画面：取消']]);
  assert.deepEqual(r.シナリオ[1].済んでいる段['画面：取消'], ['入力']);
});
