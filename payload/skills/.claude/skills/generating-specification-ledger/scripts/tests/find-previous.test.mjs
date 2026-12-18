#!/usr/bin/env node
// 目的: find-previous.mjs が、前の仕様のトレーサビリティがないときは null、日時のフォルダが 2 つあるときはいちばん新しい方を出し、形に外れる前の仕様のトレーサビリティで終了コード 1 になるかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/、tests/make-sample-input/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { INPUT, build, docArgs, firstHalf, mkWork, must, plan, readJson, secondHalf, sh } from './test-helper.mjs';

test('find-previous', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    assert.equal(JSON.parse(must(sh('find-previous.mjs', [w.out])).stdout).前のフォルダ, null);
    const d1 = build(w, 'なし', '2026-12-18-100000');
    const d2 = build(w, d1, '2026-12-18-110000');
    assert.equal(JSON.parse(must(sh('find-previous.mjs', [w.out])).stdout).前のフォルダ, d2);
    fs.writeFileSync(path.join(d2, 'つながり.json'), '{}');
    assert.equal(sh('find-previous.mjs', [w.out]).status, 1);
    assert.equal(sh('find-previous.mjs').status, 2);
  } finally { w.cleanup(); }
});
