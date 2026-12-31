#!/usr/bin/env node
// 目的: 見た目の差.mjs が、画面の名前と識別を同じ条件から同じ値に作り、動作の名前と引数が正しくない呼び出しを終了コード 2 で止めることを確かめる
// 引数: なし
// 読むもの: ../見た目の差.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { captureId, identityOf, screenId } from '../見た目の差.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '見た目の差.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('画面の名前と識別', () => {
  assert.match(screenId('/a/b?c=1'), /^a-b-c-1-[0-9a-f]{6}$/);
  assert.match(screenId('/'), /^root-[0-9a-f]{6}$/);
  assert.equal(captureId('/a', 375, 'dark'), `${screenId('/a')}-375px-dark`);
  assert.equal(identityOf('/a', 375, 'dark'), identityOf('/a', 375, 'dark'));
  assert.notEqual(identityOf('/a', 375, 'dark'), identityOf('/a', 375, 'light'));
});

test('pixelmatch と pngjs がないときは、ない物の名前を出して 127', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'tools-'));
  try {
    const r = spawnSync(process.execPath, [script, 'make-sample', path.join(tmp, '見本')], { encoding: 'utf8', env: { ...process.env, VRT_TOOLS: path.join(tmp, 'ない') } });
    assert.equal(r.status, 127, r.stderr);
    assert.match(r.stderr, /^理由: ない物: pixelmatch と pngjs/m);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('正しくない呼び出し', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shots-'));
  try {
    assert.equal(run('ない動作').status, 2);
    const noTmp = run('compare-shots');
    assert.equal(noTmp.status, 2);
    assert.match(noTmp.stderr, /引数 --tmp がない/);
    const empty = run('compare-shots', '--tmp', tmp);
    assert.equal(empty.status, 2);
    assert.match(empty.stderr, /がない/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
