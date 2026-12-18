#!/usr/bin/env node
// 目的: show-result.mjs が、成果物の表示「仕様のトレーサビリティを作りました」の行(記載、状態、つながり、承認、待っているもの、読めなかった資料)を出すかを確かめる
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

test('show-result', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const d1 = build(w, 'なし', '2026-12-18-100000');
    const out = must(sh('show-result.mjs', [d1, 'なし'])).stdout;
    assert.ok(out.startsWith('**仕様のトレーサビリティを作りました**\n'));
    for (const s of ['- 記載: 19 件(要件 7、基本設計 6、詳細設計 6)', '- つながり: 12 件(番号 8、人が承認した案 4)', '- 今回承認したもの: 6 件', '- 承認を待っている上流の記載: 0 件', '- 読めなかった資料: 1 件']) assert.ok(out.includes(s), s);
    assert.equal(sh('show-result.mjs').status, 2);
  } finally { w.cleanup(); }
});
