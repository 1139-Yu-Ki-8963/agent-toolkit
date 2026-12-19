#!/usr/bin/env node
// 目的: make-answer-html.mjs が、承認の候補を見る HTML を書き、入力欄、選択の印、保存のボタンを持たず、外のファイルを読まないかを確かめる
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

test('make-answer-html', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    firstHalf(w);
    plan(w);
    must(sh('collect-proposals.mjs', [w.tmp]));
    const out = JSON.parse(must(sh('make-answer-html.mjs', [w.tmp])).stdout);
    const html = fs.readFileSync(out['HTML のパス'], 'utf8');
    assert.ok(html.includes('候補-6') && html.includes('会員証の再発行'));
    // 明るい表示と暗い表示の切り替えのボタンの JS は、<head> の中に 1 つだけ持つ。答えを書く入力欄と保存のボタンは、その JS の外に持たない
    const head = html.slice(0, html.indexOf('</head>'));
    assert.ok(head.includes("localStorage.getItem('so-theme')") && head.includes('so-theme-toggle'), '切り替えの JS を <head> の中に持つ');
    const body = html.replace(/<script>[\s\S]*?<\/script>/, '');
    assert.ok(!/<(input|button|select|textarea|form|script|link)\b/i.test(body), '入力欄、ボタン、外のファイルを持たない');
    assert.equal(sh('make-answer-html.mjs').status, 2);
  } finally { w.cleanup(); }
});
