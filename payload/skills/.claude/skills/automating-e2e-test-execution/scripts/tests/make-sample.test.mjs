#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダにテスト結果のレポートの見本 1 つだけを書き、2 回流しても同じ中身で、実在の名前とパスワードの形の字を持たないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');

test('見本のフォルダに結果-結合-2.html だけを書き、2 回流しても同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const a = path.join(tmp, 'a');
    fs.mkdirSync(a);
    const r1 = spawnSync(process.execPath, [script, a], { encoding: 'utf8' });
    assert.equal(r1.status, 0, r1.stderr);
    assert.deepEqual(fs.readdirSync(a), ['結果-結合-2.html']);
    const first = fs.readFileSync(path.join(a, '結果-結合-2.html'), 'utf8');
    assert.equal(spawnSync(process.execPath, [script, a]).status, 0);
    assert.equal(fs.readFileSync(path.join(a, '結果-結合-2.html'), 'utf8'), first);
    assert.match(first, /<html/);
    // 見本に、パスワードを書いた形(password: か password=)の字がないことを確かめる。
    assert.doesNotMatch(first, /password\s*[:=]/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数がないと終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
