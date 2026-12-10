#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに 3 つのファイルを書き、2 回流して同じ中身になることと、引数の誤りで 2 になることを確かめる。
// 引数: なし
// 読むもの: 1 つ上の make-sample.mjs と、それが読むもの
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const FILES = ['e2e/users.env.template', 'e2e/fill-users-env.mjs', 'e2e/info/既存のアカウント.html'];
try {
  assert.equal(run(path.join(tmp, 'a')).status, 0, '1 回目は 0 で終わる');
  assert.equal(run(path.join(tmp, 'b')).status, 0, '2 回目は 0 で終わる');
  for (const f of FILES) {
    assert.ok(fs.existsSync(path.join(tmp, 'a', f)), `${f} を書く`);
    assert.ok(fs.readFileSync(path.join(tmp, 'a', f)).equals(fs.readFileSync(path.join(tmp, 'b', f))), `${f} は 2 回流して同じ中身`);
  }
  assert.ok(fs.readFileSync(path.join(tmp, 'a', FILES[0]), 'utf8').includes('E2E_USER_KITA_CLERK_ROLE=北店のclerk'), '見本の雛形は ROLE を「<所属>の<権限>」で持つ');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
