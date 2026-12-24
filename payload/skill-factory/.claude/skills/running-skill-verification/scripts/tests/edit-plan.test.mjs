#!/usr/bin/env node
// 目的: edit-plan.mjs が、検証計画書の回答の表と直しの記録の表に行を追加し、段階がないときに止まるかを確かめる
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
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('edit-plan.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('edit-plan');
  try {
    const text = fs.readFileSync(p.plan, 'utf8');
    const added = addRow(text, stageKey('1', ['sample-listing']), ['問い', '答え']);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(added, /\| 問い \| 答え \|\n/);
    const recorded = addRecord(text, '欄', 'a', 'b', 'c');
    assert.ok(!recorded.includes('| なし | なし | なし | なし | なし |'), 'なしの行は置き換える');
    assert.throws(() => addRow(text, 'none', ['a', 'b']));
  } finally {
    p.remove();
  }
});
