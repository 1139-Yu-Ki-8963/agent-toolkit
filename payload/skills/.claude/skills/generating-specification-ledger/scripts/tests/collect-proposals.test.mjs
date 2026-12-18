#!/usr/bin/env node
// 目的: collect-proposals.mjs が、見本の案から 6 件の候補を番号 1 から並べ、決まらない上流のキーを別に持ち、組の案がないときに終了コード 1 になるかを確かめる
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

test('collect-proposals', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    firstHalf(w);
    assert.equal(sh('collect-proposals.mjs', [w.tmp]).status, 1, '組の案がない');
    plan(w);
    const r = JSON.parse(must(sh('collect-proposals.mjs', [w.tmp])).stdout);
    assert.deepEqual(r, { 候補の件数: 6, 人が決めるの件数: 0 });
    const c = readJson(path.join(w.tmp, '承認の候補.json')).候補;
    assert.deepEqual(c.map((x) => x.番号), [1, 2, 3, 4, 5, 6]);
    assert.ok(c.every((x) => /^[0-9a-f]{16}$/.test(x.識別)) && new Set(c.map((x) => x.識別)).size === 6, '識別は 16 桁で、候補ごとに違う');
    assert.ok(c.every((x) => !('上流の文' in x) && !('下流の文' in x)), '候補は記載の文を持たない');
    assert.deepEqual(c.map((x) => x.種類).sort(), ['つながりの案', 'つながりの案', 'つながりの案', 'つながりの案', '下流に無いの案', '下流に無いの案']);
    plan(w, false);
    assert.deepEqual(JSON.parse(must(sh('collect-proposals.mjs', [w.tmp])).stdout), { 候補の件数: 6, 人が決めるの件数: 6 });
    assert.ok(readJson(path.join(w.tmp, '承認の候補.json')).候補.every((x) => x.種類 === '人が決める' && x.下流のキー === null), '人が決める案は、下流に無いかを聞く候補になる');
    assert.equal(sh('collect-proposals.mjs').status, 2);
  } finally { w.cleanup(); }
});
