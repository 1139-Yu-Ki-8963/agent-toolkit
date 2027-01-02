#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに結果の JSON と指摘の一覧を書き、2 回流しても同じ中身にし、引数がないときに 2 を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const script = path.join(import.meta.dirname, '..', 'make-sample.mjs');

test('結果の JSON の見本を書き、2 回流しても同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const run = () => {
      const r = spawnSync(process.execPath, [script, path.join(tmp, 'a')], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return fs.readFileSync(path.join(tmp, 'a', '結果の JSON.txt'), 'utf8');
    };
    const first = run();
    assert.equal(run(), first);
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'a')).sort(), ['指摘の一覧.txt', '結果の JSON.txt']);
    const r = JSON.parse(first);
    assert.deepEqual([r.スキル, r.合否, r.件数.不合格], ['summarizing-logs', '不合格', 2]);
    assert.equal(spawnSync(process.execPath, [script]).status, 2, '引数の数が違うときは 2');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
