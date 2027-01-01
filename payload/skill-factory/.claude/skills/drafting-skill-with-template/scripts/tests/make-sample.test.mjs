#!/usr/bin/env node
// 目的: make-sample.mjs が、登録できたときと、直す空欄があるときの見本を書くことを確かめる
// 引数: なし
// 読むもの: ../make-sample.mjs、../run-form.mjs、../../samples/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は全部合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-sample-test-'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
test('見本の 2 つのファイルが、samples/ のファイルと同じになる', () => {
  const r = spawnSync(process.execPath, [path.join(here, '../make-sample.mjs'), root], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  for (const f of ['登録できたとき.txt', '空欄を直すとき.txt']) assert.equal(fs.readFileSync(path.join(root, f), 'utf8'), fs.readFileSync(path.join(here, '../../samples', f), 'utf8'));
});
test('引数がなければ止まる', () => { assert.equal(spawnSync(process.execPath, [path.join(here, '../make-sample.mjs')]).status, 2); });
