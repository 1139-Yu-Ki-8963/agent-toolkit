#!/usr/bin/env node
// 目的: plan.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './fixture.mjs';
import { assertPlain, firstMessage, parsePlan, quoteHolds, snapshot, splitRow, stageResult } from '../plan.mjs';
const p = setup('plan');
try {
  const plan = parsePlan(fs.readFileSync(p.plan, 'utf8'));
  assert.equal(plan.段階.length, 1);
  assert.equal(firstMessage(plan.段階[0]), '一覧を作って\n質問されたら、次のとおり答える。\n読む人は誰ですか: 新しい職員です\n');
  assert.equal(firstMessage({ 依頼の文: '作って', 回答: [] }), '作って\n');
  assert.deepEqual(splitRow('| a | b \\| c |'), ['a', 'b | c']);
  assert.throws(() => assertPlain(p.subject, '../origin'), /外を指す/);
  fs.symlinkSync(p.origin, path.join(p.subject, 'link'));
  assert.throws(() => assertPlain(p.subject, 'link/SKILL.md'), /シンボリックリンク/);
  assert.deepEqual(Object.keys(snapshot(p.subject)), ['app.txt']);
  assert.equal(quoteHolds(p.subject, { パス: 'app.txt', 行: 1, 引用: 'app' }), true);
  assert.equal(quoteHolds(p.subject, { パス: '../baseline.txt', 行: 1, 引用: 'a' }), false);
  const conditions = [{ 番号: '1', キー: 'k', 決まり方: 'AI の判断', 流す回数: 3, はいの回数: 2 }];
  const run = (a) => ({ キー: 'k', 有効: true, 結果: { 条件: { 1: a }, 止まりの外れ: [] } });
  const result = (answers) => stageResult({ 条件: conditions }, { 回: answers.map(run) }, { キー: 'k' });
  assert.equal(result(['いいえ']), '未了');
  assert.equal(result(['いいえ', 'いいえ']), '外れ');
  assert.equal(result(['はい', 'いいえ', 'はい']), '合格');
  console.log('plan.test.mjs: すべて合格');
} finally {
  p.remove();
}
