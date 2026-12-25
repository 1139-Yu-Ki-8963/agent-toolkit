#!/usr/bin/env node
// 目的: 表示の行を 1 字も変えずに出すことと、終了コードを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-lines.mjs');
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('show-lines.mjs', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rsc-sl-'));
  try {
    assert.equal(run(tmp).status, 5);
    fs.writeFileSync(path.join(tmp, '出力.json'), JSON.stringify({ 表示の行: ['レポート: /a', '結果: /b'] }));
    assert.equal(run(tmp).stdout, 'レポート: /a\n結果: /b\n');
    assert.equal(run().status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
