#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに users.env と使う人がすること.txt を書き、2 回流して同じ中身になるかと、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
try {
  const out = path.join(root, 'sample');
  let r = run(out);
  assert.equal(r.status, 0, `見本を書く(${r.stderr})`);
  const envFile = path.join(out, 'library-app', 'e2e', 'secrets', 'users.env');
  const env = fs.readFileSync(envFile, 'utf8');
  assert.ok(env.includes('E2E_USER_ADMIN_ID=admin') && env.includes('E2E_USER_STAFF_PASSWORD=\n'), 'users.env に利用者ごとの 3 行を書き、PASSWORD は空');
  const frame = fs.readFileSync(path.join(out, '使う人がすること.txt'), 'utf8');
  assert.ok(frame.startsWith('━━ ここから、') && frame.includes(envFile), '使う人がすること.txt は、枠で始まり、users.env のパスを持つ');
  const second = path.join(root, 'sample2');
  assert.equal(run(second).status, 0, '2 回目も 0');
  assert.equal(fs.readFileSync(path.join(second, 'library-app', 'e2e', 'secrets', 'users.env'), 'utf8'), env, '2 回流して users.env が同じ');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
