#!/usr/bin/env node
// 目的: check-written.mjs の終了コードが、そろっている場合に 0、欠ける場合に 1、引数の誤りで 2 になるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-written.mjs');
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' }).status;

test('書いたファイルの有無で終了コードが決まる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-'));
  try {
    const def = path.join(tmp, '入力の定義.json');
    assert.equal(run('確かめる', def), 0);
    assert.equal(run('直す', def), 1);
    fs.writeFileSync(def, '{}');
    assert.equal(run('直す', def), 1);
    fs.writeFileSync(path.join(tmp, '入力の定義を確かめる.html'), '<p></p>');
    assert.equal(run('直す', def), 0);
    assert.equal(run(), 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
