#!/usr/bin/env node
// 目的: scripts/drop-failed.mjs が、通らなかった項目だけを見送った項目に加えるかを確かめる
// 引数: なし
// 読むもの: scripts/drop-failed.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from './ajv-skip.mjs';
import { change, ENTRY, makeStage } from './stage.mjs';

const opt = { skip: AJV_SKIP };
test('通らない項目を加え、前の回の見送りを残す', opt, () => {
  const s = makeStage();
  const other = { ...ENTRY, word: '別' };
  s.put('tmp/変更の内容.json', change());
  s.put('tmp/案/ai-words-dict.json', { entries: [ENTRY, other] });
  s.put('tmp/試験の結果.json', { 版: '1', 項目: [{ 語: '概ね', 使い方: 'x', 合否: '通った', 例文: [] }, { 語: '別', 使い方: 'x', 合否: '通らない', 例文: [] }] });
  s.put('tmp/見送った項目.json', { 版: '1', 見送った項目: [{ 語: '前', 使い方: 'x', 理由: 'y', 代わり: 'z', 項目の文字列: '{}', 依頼の文字列: '[]' }] });
  const r = s.run('drop-failed');
  assert.equal(r.status, 0, r.stderr);
  const list = s.read('tmp/見送った項目.json').見送った項目;
  assert.deepEqual(list.map((d) => d.語), ['前', '別']);
  assert.equal(list[1].項目の文字列, JSON.stringify(other));
  assert.equal(list[1].依頼の文字列, '[]');
});
test('試験の結果がないときは 5', opt, () => {
  assert.equal(makeStage().run('drop-failed').status, 5);
});
