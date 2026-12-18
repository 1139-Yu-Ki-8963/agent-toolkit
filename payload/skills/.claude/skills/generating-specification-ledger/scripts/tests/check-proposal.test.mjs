#!/usr/bin/env node
// 目的: check-proposal.mjs が、見本の案を通し、対象が案にないとき、対象にない上流のキーのとき、隣り合わない工程の下流のキーのとき、2 つの分け方にあるときに終了コード 1 にするかを確かめる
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

test('check-proposal', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    firstHalf(w);
    plan(w);
    assert.equal(sh('check-proposal.mjs', [w.tmp, '1']).status, 0);
    const p = path.join(w.tmp, '案-1.json');
    const orig = readJson(p);
    const run = (f) => { const c = JSON.parse(JSON.stringify(orig)); f(c); fs.writeFileSync(p, JSON.stringify(c)); return sh('check-proposal.mjs', [w.tmp, '1']); };
    assert.equal(run((c) => { c.下流に無い.pop(); }).status, 1, '対象が案にない');
    assert.equal(run((c) => { c.つながりの案[0].上流のキー = 'K-なし'; }).status, 1, '対象にないキー');
    assert.equal(run((c) => { c.つながりの案[0].下流のキー = 'K-79dbf2892f67'; }).status, 1, '隣り合わない工程');
    assert.equal(run((c) => { c.人が決める.push({ 上流のキー: 'B-03' }); }).status, 1, '2 つの分け方');
    assert.equal(run((c) => { delete c.人が決める; c.決まらない = []; }).status, 1, '「決まらない」の欄は形に外れる');
    assert.equal(sh('check-proposal.mjs', [w.tmp]).status, 2);
  } finally { w.cleanup(); }
});
