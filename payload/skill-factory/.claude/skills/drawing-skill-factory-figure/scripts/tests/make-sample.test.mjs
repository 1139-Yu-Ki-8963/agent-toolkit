#!/usr/bin/env node
// 目的: make-sample.mjs が、判定の結果の図の見本 1 つだけを決まったパスに書き、流すたびに同じ中身を書くことと、引数がないときに終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs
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

test('見本を 1 つ書き、2 回流して同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const out = path.join(tmp, '見本');
    const go = () => spawnSync(process.execPath, [script, out], { encoding: 'utf8' });
    assert.equal(go().status, 0);
    const rel = path.join('output', '2026-12-01-0900', 'ui', 'figures', '8-1-判定の結果の図.svg');
    const first = fs.readFileSync(path.join(out, rel), 'utf8');
    assert.match(first, />合格 3</);
    assert.match(first, />ケース TC-04 · S-04-1: 不合格 · /);
    assert.deepEqual(fs.readdirSync(out, { recursive: true }).filter((p) => p.endsWith('.svg')), [rel]);
    assert.equal(go().status, 0);
    assert.equal(fs.readFileSync(path.join(out, rel), 'utf8'), first);
    assert.equal(spawnSync(process.execPath, [script]).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
