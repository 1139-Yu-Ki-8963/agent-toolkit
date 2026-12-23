#!/usr/bin/env node
// 目的: make-sample.mjs が、2 回流して同じ中身の見本を書くかを確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプトと assets のファイル
// 書くもの: 一時フォルダだけ
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
test('見本は 3 ファイルで、毎回同じ', () => {
  const read = () => {
    const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'sample-'));
    execFileSync('node', [script, dir]);
    const out = fs.readdirSync(dir).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
    fs.rmSync(dir, { recursive: true, force: true });
    return out;
  };
  const first = read();
  assert.equal(first.length, 3);
  assert.deepEqual(read(), first);
});
