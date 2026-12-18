#!/usr/bin/env node
// 目的: find-targets.mjs が、メモリの上の DB の SQL で、下流へのつながりがない上流の記載 6 件を 1 組の材料にし、前の承認を引き継いで 0 件にするかを確かめる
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

test('find-targets', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const r = firstHalf(w);
    assert.deepEqual(r, { 案の要否: 'あり', 案の組の件数: 1, 対象の件数: 6, 使えなくなった承認の件数: 0 });
    const m = readJson(path.join(w.tmp, '案の材料-1.json'));
    assert.deepEqual(m.対象.map((t) => t.工程).sort(), ['基本設計', '基本設計', '基本設計', '要件', '要件', '要件']);
    assert.ok(m.下流の候補.every((c) => c.工程 !== '要件'));
    const d1 = build(w, 'なし', '2026-12-18-100000');
    assert.equal(firstHalf(w, d1).対象の件数, 0);
    assert.ok(!fs.existsSync(path.join(w.tmp, '案の材料-1.json')));
    assert.equal(sh('find-targets.mjs').status, 2);
  } finally { w.cleanup(); }
});
