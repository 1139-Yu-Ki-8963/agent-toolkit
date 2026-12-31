#!/usr/bin/env node
// 目的: 見本を作るコマンドが、レポートの見本を書くことを確かめる
// 引数: なし
// 読むもの: スキルの .tools の pngjs(ないときは飛ばす)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTools } from '../画面の記録.mjs';

const tools = await loadTools().catch(() => null);
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '画面の記録.mjs');

test('見本を書く。引数がないときは 2', { skip: !tools }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rsc-ms-'));
  try {
    assert.equal(spawnSync(process.execPath, [script, 'make-sample', tmp]).status, 0);
    assert.ok(fs.existsSync(path.join(tmp, '作業の前後のレポート.html')));
    assert.equal(spawnSync(process.execPath, [script, 'make-sample']).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
