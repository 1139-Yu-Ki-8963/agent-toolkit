#!/usr/bin/env node
// 目的: render-report.mjs が作る仕様のトレーサビリティの報告 HTML が、5 つの節を持ち、外のファイルを読まず、同じ入力から同じ文字になるかを確かめる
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

test('render-report', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const d1 = build(w, 'なし', '2026-12-18-100000');
    const html = fs.readFileSync(path.join(d1, '仕様のトレーサビリティの報告.html'), 'utf8');
    for (const h of ['記載の件数', 'つながりの件数と出どころ', '今回承認したもの', '承認を待っているもの', '読めなかった資料']) assert.ok(html.includes(`<h2>${h}</h2>`), h);
    assert.ok(html.includes('画面一覧.xlsx'));
    assert.ok(!/<script\b[^>]*\bsrc=|<(link|img)\b|https?:\/\//i.test(html), '外のファイルを読まない');
    const head = html.slice(0, html.indexOf('</head>'));
    assert.ok(head.includes("localStorage.getItem('so-theme')") && head.includes('so-theme-toggle'), '切り替えの JS を <head> の中に持つ');
    const d2 = build(w, 'なし', '2026-12-18-120000');
    assert.equal(fs.readFileSync(path.join(d2, '仕様のトレーサビリティの報告.html'), 'utf8'), html, '同じ入力から同じ HTML');
    assert.equal(sh('render-report.mjs').status, 2);
  } finally { w.cleanup(); }
});
