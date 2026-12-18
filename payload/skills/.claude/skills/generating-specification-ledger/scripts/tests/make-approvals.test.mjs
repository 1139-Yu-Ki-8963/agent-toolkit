#!/usr/bin/env node
// 目的: make-approvals.mjs が、答えの文(すべて承認、候補ごとの答え、決めた人)を読み、書かなかった候補を今は決めないにし、聞いていない番号や読めない行で終了コード 5 になるかを確かめる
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

test('make-approvals', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    firstHalf(w);
    plan(w);
    must(sh('collect-proposals.mjs', [w.tmp]));
    must(sh('decide-ask-mode.mjs', [w.tmp]));
    const ans = path.join(w.tmp, '使う人の答えの文-1.txt');
    const run = (text) => { fs.writeFileSync(ans, text); return sh('make-approvals.mjs', [w.tmp, '名乗りなし', '--日', '2026-12-18']); };
    assert.equal(run('決めた人: 鈴木\n候補-1: 承認\n候補-2: 承認しない\n候補-3: 今は決めない\n').status, 0);
    const r = readJson(path.join(w.tmp, '承認の結果.json'));
    assert.equal(r.決めた人, '鈴木');
    assert.deepEqual(r.結果.map((x) => x.答え), ['承認', '承認しない', '今は決めない', '今は決めない', '今は決めない', '今は決めない']);
    assert.equal(run('すべて承認\n').status, 0);
    assert.ok(readJson(path.join(w.tmp, '承認の結果.json')).結果.every((x) => x.答え === '承認'));
    assert.equal(readJson(path.join(w.tmp, '承認の結果.json')).決めた人, '名乗りなし');
    const bad1 = run('候補-99: 承認\n');
    assert.equal(bad1.status, 5);
    assert.ok(bad1.stderr.includes('理由:') && bad1.stderr.includes('候補-99') && bad1.stderr.includes('ユーザーが次にすること:'), '聞いていない番号を標準エラーに出す');
    const bad2 = run('よく分からない\n');
    assert.equal(bad2.status, 5);
    assert.ok(bad2.stderr.includes('よく分からない'), '読めない行を標準エラーに出す');
    assert.equal(sh('make-approvals.mjs', [w.tmp]).status, 2);
  } finally { w.cleanup(); }
});
