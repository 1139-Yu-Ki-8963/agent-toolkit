#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに skills/summarizing-logs/tests/テスト計画書.md だけを書き、2 回流しても同じ中身になるかと、引数がないと終了コード 2 になるかを確かめる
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

test('見本のフォルダに skills/summarizing-logs/tests/テスト計画書.md だけを書き、2 回流しても同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const r1 = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
    assert.equal(r1.status, 0, r1.stderr);
    assert.deepEqual(fs.readdirSync(tmp), ['skills']);
    const dir = path.join(tmp, 'skills', 'summarizing-logs', 'tests');
    assert.deepEqual(fs.readdirSync(dir), ['テスト計画書.md']);
    const plan = fs.readFileSync(path.join(dir, 'テスト計画書.md'), 'utf8');
    assert.match(plan, /^# テスト計画書: summarizing-logs\n/);
    assert.match(plan, /\n## テストの成果物\n/);
    assert.equal(spawnSync(process.execPath, [script, tmp]).status, 0);
    assert.equal(fs.readFileSync(path.join(dir, 'テスト計画書.md'), 'utf8'), plan);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数がないと終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
