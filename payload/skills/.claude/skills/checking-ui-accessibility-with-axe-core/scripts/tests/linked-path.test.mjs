#!/usr/bin/env node
// 目的: 直接実行するスクリプトが、シンボリックリンクを通ったパスで実行しても、何もせずに終わらず、引数の誤りを終了コード 2 で伝えるかを確かめる
// 引数: なし
// 読むもの: ../ の decide-inputs.mjs、run-axe.mjs、build-result.mjs、write-outputs.mjs、check-written.mjs、show-summary.mjs、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('リンクを通ったパスで引数なしに実行すると、どのスクリプトも「理由: 」を出して終了コード 2 で止まる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'linked-path-'));
  try {
    const link = path.join(tmp, 'link');
    fs.symlinkSync(scripts, link, 'junction');
    for (const name of ['decide-inputs.mjs', 'run-axe.mjs', 'build-result.mjs', 'write-outputs.mjs', 'check-written.mjs', 'show-summary.mjs', 'make-sample.mjs']) {
      const r = spawnSync(process.execPath, [path.join(link, name)], { encoding: 'utf8' });
      assert.equal(r.status, 2, name);
      assert.ok(r.stderr.includes('理由: '), name);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
