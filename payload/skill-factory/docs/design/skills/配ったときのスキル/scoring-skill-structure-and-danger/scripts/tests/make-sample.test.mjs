#!/usr/bin/env node
// 目的: make-sample.mjs が、samples/ と同じ見本を書くことを確かめる
// 引数: なし
// 読むもの: scripts/make-sample.mjs と samples/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わると消す)
// 終了コード: 0 はすべて成功。1 は失敗したテストがある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const SAMPLES = path.join(path.dirname(S), '..', 'samples');
test('見本を 4 つ書き、samples/ と同じになる', () => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
  try {
    const r = spawnSync(process.execPath, [S, d], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(fs.readdirSync(d).sort(), fs.readdirSync(SAMPLES).sort());
    for (const f of fs.readdirSync(d)) assert.equal(fs.readFileSync(path.join(d, f), 'utf8'), fs.readFileSync(path.join(SAMPLES, f), 'utf8'), f);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test('見本のフォルダを渡さないときは、終了コード 2', () => assert.equal(spawnSync(process.execPath, [S]).status, 2));
