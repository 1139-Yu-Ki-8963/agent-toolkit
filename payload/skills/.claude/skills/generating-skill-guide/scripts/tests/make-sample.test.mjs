#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに guide.html を書き、2 回流して 1 字も違わないかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  assert.equal(run(path.join(tmp, 'a')).status, 0, '見本を書けたら 0');
  assert.equal(run(path.join(tmp, 'b')).status, 0, '2 回目も 0');
  const a = fs.readFileSync(path.join(tmp, 'a', 'guide.html'), 'utf8');
  assert.equal(a, fs.readFileSync(path.join(tmp, 'b', 'guide.html'), 'utf8'), '2 回流して 1 字も違わない');
  assert.ok(a.includes('<h1>ログの要約</h1>'), '架空のスキルの題名を持つ');
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'a')), ['guide.html'], '見本のフォルダには guide.html だけを書く');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
