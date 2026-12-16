#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに 4 つのファイルを書き、2 回流しても同じ中身になり、引数がないときに終了コード 2 を返すかを確かめる。
// 引数: なし
// 読むもの: ../make-sample.mjs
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
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const FILES = ['テストケース-単体.md', 'テストケース-結合.md', 'テストケース-総合.md', 'テスト仕様書.html'];
const read = (dir) => FILES.map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
try {
  const dir = path.join(tmp, '見本');
  const first = run(dir);
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(fs.readdirSync(dir).sort(), [...FILES].sort(), '見本のフォルダに 4 つのファイルだけがある');
  const before = read(dir);
  const again = run(dir);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(read(dir), before, '同じフォルダで 2 回流しても、4 つのファイルの中身が 1 字も違わない');
  const other = path.join(tmp, '別の見本');
  assert.equal(run(other).status, 0, '別のフォルダでも書ける');
  assert.deepEqual(read(other), before, '別のフォルダに書いても、4 つのファイルの中身が 1 字も違わない');
  const none = run();
  assert.equal(none.status, 2, '引数がないときは 2');
  assert.ok(none.stderr.length > 0, '引数がないときは標準エラーに理由を出す');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
