#!/usr/bin/env node
// 目的: build-report.mjs の、補った版(欄「画面の測定」を持つ結果)の報告の HTML に、測った画面と写真(data URI)、測れなかった画面と理由、画面に出た部品、画面で測って決まった使いみちの章が入ることと、元の結果(欄を持たない)では、その章が入らないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../build-report.mjs、../make-sample.mjs の架空の入力
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { augment } from '../build-augmented.mjs';
import { buildHtml } from '../build-report.mjs';
import { sampleInventory, sampleMeasured } from '../make-sample.mjs';

test('元の結果(画面の測定の欄がない)の HTML は、画面で測った章を持たない', () => {
  const html = buildHtml(sampleInventory());
  assert.ok(!html.includes('画面を開いて測った画面'));
  assert.ok(!html.includes('画面で測って決まった'));
  assert.match(html, /値の使いみちごとの見つかり方/);
});

test('補った版の HTML は、測った画面、測れなかった画面、画面に出た部品、画面で測って決まった使いみちを持つ', () => {
  const { next } = augment(sampleInventory(), sampleMeasured(), { originalName: 'x', nowText: 't' });
  const html = buildHtml(next, null);
  assert.match(html, /画面を開いて測った画面/);
  assert.match(html, /測れなかった画面/);
  assert.match(html, /どの利用者でも開けなかった/);
  assert.match(html, /画面に出た部品/);
  assert.match(html, /画面で測って決まった\(\d+ 件\)/);
  assert.match(html, /写真のファイルがない/);
});
