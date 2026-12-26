#!/usr/bin/env node
// 目的: scripts/show-list.mjs が、語の数と項目の数の見出しと表を出すかを確かめる
// 引数: なし
// 読むもの: scripts/show-list.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from './ajv-skip.mjs';
import { listText } from '../show-list.mjs';
import { change, ENTRY, makeStage } from './stage.mjs';

test('同じ語の 2 項目を 1 語と数え、縦棒を区切りに読ませない', () => {
  const text = listText([ENTRY, { ...ENTRY, usage: 'a|b' }]);
  assert.match(text, /^禁止語の一覧\(1 語、2 項目\)\n\n\| 語 \| 止める形 \|/, '語と項目の数の見出しの 2 行あとに、表の見出しの行がある');
  assert.ok(text.includes('a\\|b'));
});
test('0 件のときは、語がないことを出す', () => {
  assert.equal(listText([]), '禁止語の一覧(0 語、0 項目)\n\n登録された語はありません。');
});
test('辞書を読んで出し、辞書がないときは 5', { skip: AJV_SKIP }, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  assert.equal(s.run('show-list').status, 5);
  s.put('work/linter/ai-words-dict.json', { entries: [ENTRY] });
  const r = s.run('show-list');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\| 概ね \|/, '表の 1 つのセルに、辞書の語がある');
});
