#!/usr/bin/env node
// 目的: site.mjs の入口が、合う呼び出しでは動作を行い、知らない動作と読めない md では決めた終了コードと 2 行の文を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の site.mjs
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site.mjs');

test('site.mjs の入口: 合う呼び出しと壊れた呼び出し', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'site-test-'));
  try {
    const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: tmp });
    fs.writeFileSync(path.join(tmp, 'flow.md'), '# 注文の流れ\n');
    const ok = run('resolve', 'flow.md', 'out');
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(JSON.parse(ok.stdout).題名, '注文の流れ');
    const missing = run('resolve', 'ない.md', 'out');
    assert.equal(missing.status, 5, missing.stderr);
    assert.match(missing.stderr, /^理由: /m);
    const unknown = run('unknown');
    assert.equal(unknown.status, 2);
    assert.match(unknown.stderr, /動作の名前がないか違う/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
