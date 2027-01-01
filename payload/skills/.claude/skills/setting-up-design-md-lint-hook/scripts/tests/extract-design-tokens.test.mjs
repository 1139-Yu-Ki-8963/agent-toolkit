#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/extract-design-tokens.sql が、front matter の値と規則の塊と候補の仕分けを読むことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/決まり/まとめ.sql/extract-design-tokens.sql、scripts/make-sample.mjs の extract()
// 書くもの: なし
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { extract, SAMPLE_DESIGN } from '../make-sample.mjs';

test('値を種類ごとに読む', () => {
  const r = extract(SAMPLE_DESIGN);
  assert.equal(r.トークン.colors.primary, '#0017C1');
  assert.equal(r.トークン.rounded.sm, '4px');
  assert.equal(r.トークン.spacing.md, '16px');
  assert.equal(r.トークン.fontSize['body-md'], '16px');
});

test('確かめる場所が「コード」の規則だけを候補にし、見出しの行を持つ', () => {
  const r = extract(SAMPLE_DESIGN);
  assert.deepEqual(r.規則.map((x) => [x.番号, x.候補]), [['Colors-01', true], ['Layout-01', false]]);
  assert.equal(SAMPLE_DESIGN.split('\n')[r.規則[0].行 - 1], r.規則[0].見出し);
  assert.equal(r.規則[0].重さ, '直す');
});

test('消した規則を数えず、front matter がないときは null', () => {
  const t = '---\nversion: alpha\n---\n\n## Colors\n\n### Colors-01: (消した規則)\n';
  assert.equal(extract(t).規則.length, 0);
  assert.equal(extract('# 見出しだけ'), null);
});

test('「コードと画面」も候補にする', () => {
  const t = '---\nversion: alpha\n---\n\n## Colors\n\n### Colors-02: 文\n- 確かめる場所: コードと画面\n';
  assert.equal(extract(t).規則[0].候補, true);
});

test('値が 150 個、規則が 100 個ある長い DESIGN.md も、メモリを使い切らずに読む', () => {
  const colors = Array.from({ length: 150 }, (_, i) => `  c${i}: "#0017C1"`);
  const rules = Array.from({ length: 100 }, (_, i) => `### Colors-${String(i + 1).padStart(2, '0')}: 文 ${i}\n- 重さ: 直す\n- 確かめる場所: コード\n- 合格の例: 例\n`);
  const r = extract(['---', 'version: alpha', 'colors:', ...colors, '---', '', '## Colors', '', ...rules].join('\n'));
  assert.equal(Object.keys(r.トークン.colors).length, 150);
  assert.equal(r.規則.length, 100);
});
