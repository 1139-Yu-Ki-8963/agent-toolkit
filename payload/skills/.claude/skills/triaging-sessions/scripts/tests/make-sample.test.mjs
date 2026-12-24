#!/usr/bin/env node
// 目的: make-sample.mjs が、見本を書いて終了コード 0 で終わり、引数がないときに 2 で終わることを確かめる。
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
try {
  assert.equal(spawnSync(process.execPath, [script, tmp]).status, 0, '見本を書くときは 0');
  assert.match(fs.readFileSync(path.join(tmp, '確認事項の一覧.txt'), 'utf8'), /確認事項/);
  assert.equal(spawnSync(process.execPath, [script]).status, 2, '引数がないときは 2');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
