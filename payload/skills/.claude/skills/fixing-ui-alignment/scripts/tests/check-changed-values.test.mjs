#!/usr/bin/env node
// 目的: 変えてはいけない指定と、共有の変数と、その変数を使うファイルを見つけるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-changed-values.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { forbiddenIn, usersOf, variablesIn } from '../check-changed-values.mjs';

test('余白と位置の変更は通し、高さ、文字の大きさ、色の変更は、指定の名前を返す', () => {
  assert.deepEqual(forbiddenIn('padding: 4px 44px;', 'padding: 4px 16px;'), []);
  assert.deepEqual(forbiddenIn('top: 5px;', ''), []);
  assert.deepEqual(forbiddenIn('font-size: 18px; color: red;', 'font-size: 14px; color: red;'), ['font-size']);
  assert.deepEqual(forbiddenIn('{ lineHeight: 20 }', '{ lineHeight: 24 }'), ['line-height']);
  assert.deepEqual(forbiddenIn('class="pl-4 h-8 text-left"', 'class="pl-2 h-9 text-right"'), ['h-8', 'h-9']);
});
test('値を変えた変数を、名前の続く別の変数と分けて、使うファイルを返す', () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-changed-values-'));
  try {
    const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); };
    put('a.css', ':root { --pad: 16px; }'); put('b.css', 'x { padding: var(--pad); }'); put('c.css', 'x { padding: var(--pad-lg); }'); put('node_modules/d.css', 'x { padding: var(--pad); }');
    assert.deepEqual(variablesIn('--pad: 16px;', '--pad: 12px;'), ['--pad']);
    assert.deepEqual(usersOf(root, '--pad', path.join(root, 'a.css')), ['b.css']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
