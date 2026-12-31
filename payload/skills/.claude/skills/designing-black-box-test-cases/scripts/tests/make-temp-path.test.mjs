#!/usr/bin/env node
// 目的: make-temp-path.mjs が、種類ごとの名前のパスを OS の一時フォルダの下に出し、同じ出力先なら同じパス、違う出力先なら別のパスにし、引数の誤りで終了コード 2 になるかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../make-temp-path.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-temp-path.mjs');
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const out = (...a) => run(...a).stdout.trim();

test('種類ごとの名前のパスを、OS の一時フォルダの下に出す', () => {
  const dir = path.join(os.tmpdir(), 'docs');
  assert.ok(out(dir, '空欄', '5-3-工程').startsWith(path.join(os.tmpdir(), '委任の指示文の空欄の5-3-工程-')));
  assert.ok(out(dir, '空欄', '5-3-工程').endsWith('.md'));
  assert.ok(out(dir, '指摘の材料').includes('テストベースへの指摘の材料-'));
  assert.ok(out(dir, '部分', '2').endsWith('-2.json'));
  assert.ok(path.basename(out(dir, '画像')).startsWith('テスト仕様書の画像-'));
});
test('同じ出力先なら同じパス、違う出力先なら別のパス', () => {
  assert.equal(out('/a/b/docs', '画像'), out('/a/b/docs', '画像'));
  assert.notEqual(out('/a/b/docs', '画像'), out('/a/c/docs', '画像'));
});
test('引数の誤りは終了コード 2 で、理由とユーザーが次にすることを出す', () => {
  for (const args of [[], ['/a'], ['/a', '空欄'], ['/a', '部分'], ['/a', '画像', 'x'], ['/a', 'ない']]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /^理由: /m);
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
  }
});
