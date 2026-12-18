#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに表示の .txt と報告の HTML を書き、2 回流して 1 字も違わず、引数の誤りで終了コード 2 になるかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/、tests/make-sample-input/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { must, sh } from './test-helper.mjs';

test('make-sample', { skip: AJV_SKIP }, () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
  try {
    must(sh('make-sample.mjs', [path.join(root, 'a')]));
    must(sh('make-sample.mjs', [path.join(root, 'b')]));
    assert.deepEqual(fs.readdirSync(path.join(root, 'a')).sort(), ['仕様のトレーサビリティの報告.html', '仕様のトレーサビリティを作りました.txt']);
    for (const f of fs.readdirSync(path.join(root, 'a'))) assert.equal(fs.readFileSync(path.join(root, 'a', f), 'utf8'), fs.readFileSync(path.join(root, 'b', f), 'utf8'), `${f} は同じ`);
    assert.ok(fs.readFileSync(path.join(root, 'a', '仕様のトレーサビリティを作りました.txt'), 'utf8').startsWith('**仕様のトレーサビリティを作りました**'));
    assert.equal(sh('make-sample.mjs').status, 2);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
