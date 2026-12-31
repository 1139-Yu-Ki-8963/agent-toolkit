#!/usr/bin/env node
// 目的: test-env.mjs の動作の呼び分けと node-version の合否を、実際に動かして確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../test-env.mjs
// 書くもの: なし
// 終了コード: 0 は全件合格、1 は不合格あり
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../test-env.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('node-version は、版の合う node のフォルダで版を 1 行出す', () => {
  const r = run('node-version', path.dirname(process.execPath));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), process.versions.node);
});

test('node を持たないフォルダは、終了コード 2 で止まる', () => {
  const r = run('node-version', path.dirname(fileURLToPath(import.meta.url)));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /版を読めない/);
});

test('知らない動作は、終了コード 2 で止まる', () => {
  const r = run('nanika');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /動作の名前が違う/);
});
