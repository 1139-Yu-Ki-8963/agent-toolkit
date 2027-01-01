#!/usr/bin/env node
// 目的: common.mjs の、表の読み取りと、対の当て方と、指摘の鍵を確かめる
// 引数: なし
// 読むもの: 1 つ上の common.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPairs, cellsOf, findingsOf, keyOf, linesOf, rowOf, tableOf } from '../common.mjs';

const pair = (前の文, 後の文) => ({ 前の文, 後の文 });

test('縦線を含むセルを、書いて読むと元に戻る', () => {
  assert.deepEqual(cellsOf(rowOf(['a | b', 'c'])), ['a | b', 'c']);
  assert.deepEqual(tableOf('前書き\n| x | y |\n|---|---|\n| 1 | 2 |\n', ['x', 'y']), [['1', '2']]);
  assert.equal(tableOf('| x | y |\n|---|---|\n| 1 | |\n', ['x', 'y']), null);
  assert.equal(tableOf('| x | z |\n|---|---|\n| 1 | 2 |\n', ['x', 'y']), null);
});

test('対は、ほかの対の後の文に当てず、後の文の記号も字のまま入れる', () => {
  assert.equal(applyPairs('a b', [pair('b', 'c$&'), pair('a', 'bb')]).text, 'bb c$&');
  assert.ok(applyPairs('a a', [pair('a', 'x')]).bad);
  assert.ok(applyPairs('abc', [pair('ab', 'x'), pair('bc', 'y')]).bad);
});

test('「指摘なし」は 0 件、形の違う文は null とし、鍵は行と根拠と引用で決まる', () => {
  assert.deepEqual(findingsOf('## 指摘の一覧\n指摘なし\n'), []);
  assert.equal(findingsOf('問題はない\n'), null);
  const f = { 'ファイル:行': '`docs/a.md:3`', 根拠: 'r', 引用: 'q', 違反の内容: 'x' };
  assert.equal(keyOf(f), keyOf({ ...f, 'ファイル:行': './docs/a.md:3', 違反の内容: 'y' }));
  assert.notEqual(keyOf(f), keyOf({ ...f, 'ファイル:行': 'docs/a.md:4' }));
  assert.deepEqual(linesOf('- a\r\n\n* b'), ['a', 'b']);
});
