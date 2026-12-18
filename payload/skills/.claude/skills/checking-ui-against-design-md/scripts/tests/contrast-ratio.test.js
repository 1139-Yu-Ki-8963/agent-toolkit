#!/usr/bin/env node
// 目的: contrast-ratio.js の色の比が、WCAG 2.2 の式の値(黒と白で 21 対 1 など)と合うかを確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の contrast-ratio.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。1 は不合格がある
const assert = require("assert");
const { test } = require("node:test");
const { contrastRatio } = require("../contrast-ratio.js");
const round = (x) => Math.round(x * 100) / 100;

test("#999999 と #ffffff の比が 2.85 対 1", () => {
  assert.equal(round(contrastRatio({ r: 153, g: 153, b: 153 }, { r: 255, g: 255, b: 255 })), 2.85);
});
test("#1a1a1a と #ffffff の比が 17.40 対 1", () => {
  assert.equal(round(contrastRatio({ r: 26, g: 26, b: 26 }, { r: 255, g: 255, b: 255 })), 17.4);
});
test("黒と白の比が 21 対 1", () => {
  assert.ok(Math.abs(contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }) - 21) < 1e-9);
});
test("比は色の順によらない", () => {
  const a = { r: 153, g: 153, b: 153 };
  const b = { r: 255, g: 255, b: 255 };
  assert.equal(contrastRatio(a, b), contrastRatio(b, a));
});
