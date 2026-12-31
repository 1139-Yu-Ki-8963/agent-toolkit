#!/usr/bin/env node
// 目的: scripts/textlint-hook.js が、HTML から見える文だけを、HTML と同じ行の数で取り出すかを確かめる
// 引数: なし
// 読むもの: scripts/textlint-hook.js
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { htmlText } = createRequire(import.meta.url)("../textlint-hook.js");

test("タグの外の文を、HTML と同じ行に置く", () => {
  const lines = htmlText("<html>\n<body>\n<p>見える文</p>\n</body>\n</html>").split("\n");
  assert.equal(lines.length, 5);
  assert.equal(lines[2], "見える文");
});

test("style の中の文を除き、行の数を保つ", () => {
  const text = htmlText("<style>\n/* 隠れた文 */\n</style>\n<p>見える文</p>");
  assert.equal(text.split("\n").length, 4);
  assert.ok(!text.includes("隠れた文"));
  assert.ok(text.includes("見える文"));
});

test("属性 alt の値と、script の中の日本語の文字列を取り出す", () => {
  const text = htmlText('<img alt="絵の説明">\n<script>const a = "画面の文";</script>');
  assert.ok(text.includes("絵の説明"));
  assert.ok(text.includes("画面の文"));
});

test("文字参照を文字に戻す", () => {
  assert.equal(htmlText("<p>甲&amp;乙</p>"), "甲&乙");
});
