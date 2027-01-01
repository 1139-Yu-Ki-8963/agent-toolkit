#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに skills/checking-logs/構成の案.md だけを書き、2 回流しても同じ中身になるかと、引数がないと終了コード 2 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');

test('見本のフォルダに skills/checking-logs/構成の案.md だけを書き、2 回流しても同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const r1 = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
    assert.equal(r1.status, 0, r1.stderr);
    assert.deepEqual(fs.readdirSync(tmp), ['skills']);
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'skills', 'checking-logs')), ['構成の案.md']);
    const plan = fs.readFileSync(path.join(tmp, 'skills', 'checking-logs', '構成の案.md'), 'utf8');
    assert.match(plan, /^# checking-logsの構成の案\n/);
    assert.match(plan, /## 11\. 値の出どころ/);
    assert.equal(spawnSync(process.execPath, [script, tmp]).status, 0);
    assert.equal(fs.readFileSync(path.join(tmp, 'skills', 'checking-logs', '構成の案.md'), 'utf8'), plan);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数がないと終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
