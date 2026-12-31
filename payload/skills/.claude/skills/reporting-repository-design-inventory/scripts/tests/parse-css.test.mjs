#!/usr/bin/env node
// 目的: parse-css.mjs が、コメントを除き、行とセレクタを持つ宣言、@import、定義するクラスを出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の parse-css.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { parseCss } from '../parse-css.mjs';

test('コメントの中は数えず、data の URL の中の「;」で区切らない', { skip: AJV_SKIP }, () => {
  const r = parseCss('/* .no { color: red; } */\n@import url("base.css");\n.a {\n  background: url(data:image/png;base64,xx) #fff;\n}\n');
  assert.deepEqual(r.クラス, ['a']);
  assert.deepEqual(r.読み込み, [{ 先: 'base.css', 行: 2 }]);
  assert.equal(r.宣言.length, 1);
  assert.equal(r.宣言[0].行, 4);
  assert.equal(r.宣言[0].セレクタ, '.a');
});

test('scss の入れ子の & と // のコメントと #{} を扱う', { skip: AJV_SKIP }, () => {
  const r = parseCss('$gap: 8px; // .no {}\n.btn {\n  &-primary { margin: #{$gap}; }\n  .icon & { color: red }\n}\n', { lineComments: true });
  assert.ok(r.クラス.includes('btn-primary'));
  assert.ok(r.クラス.includes('icon'));
  assert.ok(!r.クラス.includes('no'));
  assert.equal(r.宣言[0].プロパティ, '$gap');
});

test('設定の JSON の「クラスの名前で値を書く CSS の指令」で始まる文は、@apply と同じに、指令の名前つきの適用にし、宣言にしない', { skip: AJV_SKIP }, () => {
  const r = parseCss('.a {\n  @apply p-2 m-1;\n  --at-apply: p-2 m-1;\n  --x: 1;\n}\n');
  assert.deepEqual(r.適用, [{ 指令: '@apply', 値: 'p-2 m-1', 行: 2 }, { 指令: '--at-apply', 値: 'p-2 m-1', 行: 3 }]);
  assert.deepEqual(r.宣言.map((d) => d.プロパティ), ['--x']);
  // 指令の名前で始まる別の名前は、指令にしない。
  assert.deepEqual(parseCss('.a { --at-apply-x: 1; }').適用, []);
});
