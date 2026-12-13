#!/usr/bin/env node
// 目的: read-markdown.mjs が、コードブロックの中の見出しを章にせず、表の「\|」を縦線として読み、セルのコードを外し、パスの先頭の「~」をホームのフォルダにし、「- <名前>:」の行の値を読むかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-markdown.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { splitChapters, firstTable, unwrapCode, resolvePath, listValue, section } from '../read-markdown.mjs';

const doc = ['# 題', '', '## 対象', '', '- テスト計画書のパス: a/b.md', '', '````text', '## 合計', '````', '', '## 表', '', '| 名前 | 値 |', '|---|---|', '| x | a \\| b |', '', '### 節', 'n', '## 終わり'].join('\n');

test('コードブロックの中の「## 」は章にしない', () => {
  const ch = splitChapters(doc);
  assert.deepEqual([...ch.keys()], ['対象', '表', '終わり']);
  assert.equal(listValue(ch.get('対象'), 'テスト計画書のパス'), 'a/b.md');
  assert.equal(listValue(ch.get('対象'), 'ない名前'), null);
});

test('表の「\\|」は縦線の文字として読み、節は次の見出しの前まで', () => {
  const ch = splitChapters(doc);
  const t = firstTable(ch.get('表'));
  assert.deepEqual(t.head, ['名前', '値']);
  assert.equal(t.rows[0]['値'], 'a | b');
  assert.deepEqual(section(ch.get('表'), '節'), ['### 節', 'n']);
});

test('セルのコードを外し、パスの先頭の「~」をホームのフォルダにする', () => {
  assert.equal(unwrapCode('`x y`'), 'x y');
  assert.equal(unwrapCode('`` a `b` ``'), 'a `b`');
  assert.equal(unwrapCode('`a` と `b`'), '`a` と `b`');
  assert.equal(resolvePath('~' + '/x'), path.join(os.homedir(), 'x'));
  assert.equal(resolvePath('rel'), path.resolve('rel'));
});
