#!/usr/bin/env node
// 目的: classify-values.mjs が、宣言を分類ごとの値に分け、値と書き方をそろえることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の classify-values.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyDeclaration as c } from '../../../共通/scripts/classify-values.mjs';

const short = (p, v) => c(p, v).map((x) => `${x.分類}:${x.値}:${x.書き方}`);

test('色は、16 進は 6 桁の小文字にし、関数と名前の書き方を分ける', () => {
  assert.deepEqual(short('color', '#1A5'), ['色:#11aa55:hex']);
  assert.deepEqual(short('background', 'url(#abc) White'), ['色:white:name']);
  assert.deepEqual(short('color', 'rgba(0, 0, 0, .5)'), ['色:rgba(0,0,0,.5):rgba']);
  assert.deepEqual(short('font-family', 'Example Sans, serif'), ['書体:Example Sans, serif:名前の並び']);
});

test('余白と角は 1 つずつに分け、0 と var と auto は数えない', () => {
  assert.deepEqual(short('margin', '0 auto 8px var(--x)'), ['余白:8px:px']);
  assert.deepEqual(short('border-radius', '4px / 2em'), ['角の丸み:4px:px', '角の丸み:2em:em']);
});

test('font の短い書き方は、大きさ、行の高さ、太さ、書体に分ける', () => {
  assert.deepEqual(short('font', 'bold 14px/1.5 "Example Serif", serif'), ['文字の大きさ:14px:px', '行の高さ:1.5:数値', '書体:Example Serif, serif:名前の並び', '文字の太さ:700:言葉']);
});

test('影と動きは、まとめて 1 つの値にする', () => {
  assert.deepEqual(short('box-shadow', 'none'), []);
  assert.deepEqual(short('transition', 'opacity 150ms, color 1s ease'), ['動き:opacity 150ms:組み合わせ', '動き:color 1s ease:組み合わせ']);
});
