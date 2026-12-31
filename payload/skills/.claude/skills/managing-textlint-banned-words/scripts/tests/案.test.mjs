#!/usr/bin/env node
// 目的: scripts/決まり/案.sql が、変更を反映した案を作り、書かない settings.json を残さないかを確かめる
// 引数: なし
// 読むもの: scripts/決まり/案.sql、scripts/決まり/登録の状態.sql、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { change, DECIDED, decided, ENTRY, makeStage, REQUEST } from './stage.mjs';

const opt = { skip: AJV_SKIP };
test('何もないときに、辞書と設定と settings.json の案を作る', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change({ 追加と変更: [REQUEST] }));
  s.put('tmp/語の項目.json', decided([{ 変更の番号: 1, 置き換える項目: [], 項目: [DECIDED] }]));
  const r = s.propose();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(s.read('tmp/案/ai-words-dict.json'), { entries: [ENTRY] });
  assert.equal(s.read('tmp/案/.textlintrc.json').rules['preset-ai-words-ja']['no-ai-words'].dictionaryMode, 'override');
  assert.equal(s.read('tmp/案/settings.json').hooks.PostToolUse.length, 1);
});
test('見送った項目を除き、登録が既にあるときは settings.json の案を消す', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  s.put('work/linter/ai-words-dict.json', { entries: [ENTRY, { ...ENTRY, word: '別' }] });
  s.propose();
  s.put('work/.claude/settings.json', s.read('tmp/案/settings.json'));
  s.put('tmp/見送った項目.json', { 版: '1', 見送った項目: [{ 語: '概ね', 使い方: 'x', 理由: 'y', 代わり: 'z', 項目の文字列: JSON.stringify(ENTRY), 依頼の文字列: '[]' }] });
  assert.equal(s.propose().status, 0);
  assert.equal(s.exists('tmp/案/settings.json'), false);
  assert.deepEqual(s.read('tmp/案/ai-words-dict.json').entries.map((e) => e.word), ['別']);
});
test('語の項目が形に合わないときは 1', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  s.put('tmp/語の項目.json', {});
  assert.equal(s.propose().status, 1);
});
