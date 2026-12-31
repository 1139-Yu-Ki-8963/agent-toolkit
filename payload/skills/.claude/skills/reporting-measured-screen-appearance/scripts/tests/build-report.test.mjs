#!/usr/bin/env node
// 目的: build-report.mjs の、補った版(欄「画面の測定」を持つ結果)の報告の HTML に、測った画面と写真(data URI)、測れなかった画面と理由、画面に出た部品、画面で測って決まった使いみちの章が入ることと、元の結果(欄を持たない)では、その章が入らないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../build-report.mjs、../make-sample.mjs の架空の入力、../../../共通/assets/skill-output-theme.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import スキル from '../../../共通/scripts/スキル.js';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { augment } from '../測定の事実.mjs';
import { buildHtml } from '../../../共通/scripts/build-report.mjs';
import { sampleInventory, sampleMeasured } from '../make-sample.mjs';

test('元の結果(画面の測定の欄がない)の HTML は、画面で測った章を持たない', { skip: AJV_SKIP }, () => {
  const html = buildHtml(sampleInventory());
  assert.ok(!html.includes('画面を開いて測った画面'));
  assert.ok(!html.includes('画面で測って決まった'));
  assert.match(html, /値の使いみちごとの見つかり方/);
});

test('補った版の HTML は、測った画面、測れなかった画面、画面に出た部品、画面で測って決まった使いみちを持つ', { skip: AJV_SKIP }, () => {
  const next = augment(sampleInventory(), sampleMeasured(), { 元: 'x', 日時: 't' });
  const html = buildHtml(next, null);
  assert.match(html, /画面を開いて測った画面/);
  assert.match(html, /測れなかった画面/);
  assert.match(html, /どの利用者でも開けなかった/);
  assert.match(html, /画面に出た部品/);
  assert.match(html, /画面で測って決まった\(\d+ 件\)/);
  assert.match(html, /写真のファイルがない/);
});

test('報告の HTML は、<head> の中の <style> のあとに、明るい表示と暗い表示の切り替えの JS(../共通/assets/skill-output-theme.js)を持つ', { skip: AJV_SKIP }, () => {
  const theme = fs.readFileSync(スキル.part(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'skill-output-theme.js')), 'utf8');
  assert.ok(buildHtml(sampleInventory()).includes(`</style>\n<script>${theme}</script></head>`));
});
