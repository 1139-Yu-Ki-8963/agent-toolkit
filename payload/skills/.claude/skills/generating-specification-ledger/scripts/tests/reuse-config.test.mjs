#!/usr/bin/env node
// 目的: reuse-config.mjs が、前の設定がないとき、文書の指定が違うときに終了コード 5、同じ文書で設定が文書に当たるときに終了コード 0 で設定を写すかを確かめる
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

test('reuse-config', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  let t = null;
  try {
    const d1 = build(w, 'なし', '2026-12-18-100000');
    t = fs.mkdtempSync(path.join(w.root, 'r-'));
    assert.equal(sh('reuse-config.mjs', ['なし', w.base, t, ...docArgs]).status, 5);
    assert.equal(sh('reuse-config.mjs', [d1, w.base, t, ...docArgs]).status, 0);
    assert.ok(fs.existsSync(path.join(t, '文書の読み方の設定.json')));
    assert.equal(sh('reuse-config.mjs', [d1, w.base, t, '--要件', '要件', '--基本設計', '基本設計']).status, 5, '文書の指定が違う');
    assert.equal(sh('reuse-config.mjs', [d1]).status, 2);
  } finally { if (t) fs.rmSync(t, { recursive: true, force: true }); w.cleanup(); }
});
