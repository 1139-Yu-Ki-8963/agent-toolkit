#!/usr/bin/env node
// 目的: 測定の事実.mjs の部品が、合う入力では番号を付けた画面の測定を返し、壊れた入力と知らない動作では何も返さないか理由を持つ誤りを投げることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 測定の事実.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import facts from '../測定の事実.mjs';
import { INVENTORY_NAME } from '../../../共通/scripts/inventory-file.mjs';

test('測定の事実.mjs: 合う入力と壊れた入力', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'facts-'));
  try {
    const screens = { 測った画面: [{ 画面のパス: '/orders' }], 測れなかった画面: [], 画面に出た部品: [] };
    fs.writeFileSync(path.join(tmp, INVENTORY_NAME), JSON.stringify({ 画面の測定: screens }));
    const ok = facts({ 動作: '確かめる', 結果: tmp });
    assert.equal(ok.番号つきの測定.測った画面[0].画面のパス, '/orders');
    assert.notDeepEqual(ok.番号つきの測定.測った画面[0], screens.測った画面[0]);

    fs.writeFileSync(path.join(tmp, INVENTORY_NAME), '{');
    assert.deepEqual(facts({ 動作: '確かめる', 結果: tmp }), {});
    assert.deepEqual(facts({ 動作: '知らない動作', 結果: tmp }), {});
    assert.throws(() => facts({ 動作: '補う', 元: path.join(tmp, 'ない'), 一時: tmp, 結果: path.join(tmp, '結果'), 日時: '2026-12-30T00:00:00+09:00' }), (e) => Array.isArray(e.案内));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
