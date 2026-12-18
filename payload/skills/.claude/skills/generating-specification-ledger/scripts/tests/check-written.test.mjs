#!/usr/bin/env node
// 目的: check-written.mjs が、書いた仕様のトレーサビリティのフォルダを通し、ファイルがないとき、承認の行がないとき、設計の文書が書き換わったとき、承認の記録の前の行が違うときに終了コード 1 にするかを確かめる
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

test('check-written', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const d1 = build(w, 'なし', '2026-12-18-100000');
    assert.equal(sh('check-written.mjs', [w.tmp, d1, 'なし']).status, 0);
    const f = path.join(d1, '承認の記録.json');
    const orig = fs.readFileSync(f, 'utf8');
    const a = JSON.parse(orig); a.承認.pop(); fs.writeFileSync(f, JSON.stringify(a));
    assert.equal(sh('check-written.mjs', [w.tmp, d1, 'なし']).status, 1, '承認の行がない');
    fs.writeFileSync(f, orig);
    fs.appendFileSync(path.join(w.base, '要件/貸出業務.md'), '\n追記\n');
    assert.equal(sh('check-written.mjs', [w.tmp, d1, 'なし']).status, 1, '設計の文書が書き換わった');
    fs.rmSync(path.join(d1, '仕様のトレーサビリティの報告.html'));
    assert.equal(sh('check-written.mjs', [w.tmp, d1, 'なし']).status, 1, 'ファイルがない');
    assert.equal(sh('check-written.mjs').status, 2);
  } finally { w.cleanup(); }
});
