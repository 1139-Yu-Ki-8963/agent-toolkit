#!/usr/bin/env node
// 目的: reply-mark.js が、一覧の版、選んだ結果の文字列、確かめの印の計算を、決めた値で出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の reply-mark.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
const test = require("node:test");
const assert = require("node:assert/strict");
const { listVersion, selectionKey, fnv } = require("../reply-mark.js");

test("listVersion は、空の配列のバイトで 4f53cda18c2b になる", () => {
  assert.equal(listVersion(Buffer.from("[]")), "4f53cda18c2b");
});

test("selectionKey は、並び順と重なりによらず、決めた形の文字列になる", () => {
  assert.equal(selectionKey([3, 1, 1], [5], { 9: 2, 2: 1 }), "fix:1,3;skip:5;plans:2=1,9=2");
  assert.equal(selectionKey([1, 3], [5, 5], { 2: 1, 9: 2 }), "fix:1,3;skip:5;plans:2=1,9=2");
  assert.equal(selectionKey([], [], {}), "fix:;skip:;plans:");
});

test("fnv は、16 進 8 桁を返し、中身が変わると値も変わる", () => {
  assert.match(fnv("fix:1,3;skip:5;plans:2=1,9=2"), /^[0-9a-f]{8}$/);
  assert.equal(fnv("a"), "e40c292c");
  assert.equal(fnv(""), "811c9dc5");
  assert.notEqual(fnv("fix:1;skip:;plans:"), fnv("fix:2;skip:;plans:"));
});
