// 目的の絵の場面の定義を SVG にする処理と、定義の誤りを止める処理を確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderScene, checkScene } from "../goal-scene.mjs";

const check = (...items) => checkScene("例", { items }).join("\n");
const paper = { t: "paper", z: 1, x: 50, y: 80, w: 100, h: 120 };

test("定義から、外のファイルに頼らない 1 つの SVG を作る", () => {
  const svg = renderScene("請求書を点検する", { items: [paper, { t: "name", z: 1, x: 100, y: 210, text: "請求書" }] });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1120" height="640"/);
  for (const word of ["請求書を点検する", "スキルの前", "実行中", "実行後", "請求書"]) assert.ok(svg.includes(word), word);
  assert.doesNotMatch(svg, /url\(|<image|<script|href=/);
});

test("正しい定義は指摘がない", () => assert.equal(check(paper), ""));
test("知らない形と、色や文字の大きさの指定を止める", () => {
  assert.match(check({ t: "cloud", z: 1 }), /ありません/);
  assert.match(check({ ...paper, fill: "#000" }), /項目「fill」を持てません/);
});
test("区画からのはみ出しを止める", () => assert.match(check({ ...paper, x: 200 }), /はみ出し/));
test("区画の間の矢印に重なる形を止める", () => assert.match(check({ ...paper, x: 130, y: 220 }), /矢印に重なり/));
test("3 行の添え書きを止める", () => assert.match(check({ t: "note", z: 1, x: 120, y: 60, lines: ["a", "b", "c"] }), /1 行か 2 行/));
test("形の端にかかる文字を止める", () => assert.match(check(paper, { t: "name", z: 1, x: 50, y: 100, text: "請求書の紙" }), /重なります/));
