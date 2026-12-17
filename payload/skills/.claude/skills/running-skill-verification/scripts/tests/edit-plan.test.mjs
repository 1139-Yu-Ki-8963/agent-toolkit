#!/usr/bin/env node
// 目的: edit-plan.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './fixture.mjs';
import { addRecord, addRow } from '../edit-plan.mjs';
import { stageKey } from '../plan.mjs';
const p = setup('edit-plan');
try {
  const text = fs.readFileSync(p.plan, 'utf8');
  const added = addRow(text, stageKey('1', ['sample-listing']), ['問い', '答え']);
  assert.match(added, /\| 問い \| 答え \|\n/);
  const recorded = addRecord(text, '欄', 'a', 'b', 'c');
  assert.ok(!recorded.includes('| なし | なし | なし | なし | なし |'), 'なしの行は置き換える');
  assert.throws(() => addRow(text, 'none', ['a', 'b']));
  console.log('edit-plan.test.mjs: すべて合格');
} finally {
  p.remove();
}
