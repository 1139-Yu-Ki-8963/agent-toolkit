#!/usr/bin/env node
// 目的: 測定の事実.mjs と 決まり/補った版.sql の、測った要素から値の行を作ること(0 と透明を除く、余白を辺ごとに分ける)、値への追加の仕方(ファイルにもある値は 1 件にまとめて出どころを両方持つ、回数の式)、使いみちの判定の直し方(元が決まっていない使いみちだけ、外の css と案件の css の判定)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../測定の事実.mjs、../決まり/補った版.sql、../make-sample.mjs の架空の入力
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { augment } from '../測定の事実.mjs';
import { sampleInventory, sampleMeasured } from '../make-sample.mjs';

const made = (inv) => augment(inv, sampleMeasured(), { 元: 'x', 日時: 't' });

test('値の行は、0 の値と透明の背景と css がない値を含まず、余白を辺ごとの値にする', { skip: AJV_SKIP }, () => {
  const facts = Object.values(made(sampleInventory()).値).flat().flatMap((v) => (v.画面で測った ?? []).map((m) => ({ ...m, value: v.値, prop: m.プロパティ })));
  assert.ok(!facts.some((f) => f.value === '0px'));
  assert.ok(!facts.some((f) => /^rgba/.test(f.value)));
  const padding = facts.filter((f) => f.prop === 'padding').map((f) => f.value);
  // 4 辺の値が出た順でなく、値の組だけを比べる
  assert.deepEqual([...new Set(padding)].sort(), ['16px', '8px']);
  const blue = facts.find((f) => f.value === '#1a5fb4' && f.prop === 'background-color');
  assert.equal(blue.当たった要素の数, 2);
  assert.equal(blue.種類, '外の css');
});

test('ファイルにもある値は 1 件にまとめ、回数は出現の件数と画面で測った要素の数の和にする。元は書き換えない', { skip: AJV_SKIP }, () => {
  const inv = sampleInventory();
  const before = JSON.stringify(inv.値);
  const values = made(inv).値;
  assert.equal(JSON.stringify(inv.値), before);
  const gray = values.色.find((v) => v.値 === '#333333');
  assert.deepEqual(gray.出どころ, ['ファイル', '画面で測った']);
  assert.equal(gray.id, 'V001');
  assert.equal(gray.回数, gray.出現.length + gray.画面で測った.reduce((n, x) => n + x.当たった要素の数, 0));
  const blue = values.色.find((v) => v.値 === '#1a5fb4');
  assert.deepEqual(blue.出どころ, ['画面で測った']);
  assert.deepEqual(blue.出現, []);
  assert.equal(blue.回数, 2);
  assert.match(blue.id, /^V\d{3}$/);
  assert.match(blue.内容の番号, /^v-[0-9a-f]{16}$/);
  const ids = Object.values(values).flat().map((v) => v.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('元が決まっていない使いみちだけ、画面で測った判定にし、外の css が多いときは外の css の判定にする', { skip: AJV_SKIP }, () => {
  const inv = sampleInventory();
  const found = made(inv)['値の使いみちごとの見つかり方'];
  const by = Object.fromEntries(found.map((f) => [f.値の使いみち.トークンの名前, f]));
  assert.equal(by['colors.primary'].判定, '画面で測った(外の css)');
  assert.equal(by['colors.primary'].見つかった値[0].値, '#1a5fb4');
  assert.deepEqual(by['colors.primary'].見つかった値[0].出どころ, ['画面で測った']);
  assert.equal(by['typography.headline-lg.fontSize'].判定, '画面で測った(案件の css)');
  const untouched = found.filter((f) => f.判定 === '案件の中で決まっていない');
  assert.ok(untouched.length >= 1);
  // 元が決まっている使いみちは変えない
  inv['値の使いみちごとの見つかり方'].find((f) => f.値の使いみち.トークンの名前 === 'colors.primary').判定 = '案件の中で決まっている';
  assert.equal(made(inv)['値の使いみちごとの見つかり方'].find((f) => f.値の使いみち.トークンの名前 === 'colors.primary').判定, '案件の中で決まっている');
});
