// 目的の絵の場面の定義を SVG にする処理と、定義の誤りを止める処理を確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderScene, checkScene, checkOutputs } from "../goal-scene.mjs";

const check = (...items) => checkScene("例", { items }).join("\n");
const paper = { t: "paper", z: 1, x: 50, y: 80, w: 100, h: 120 };

test("定義から、外のファイルに頼らない 1 つの SVG を作る", () => {
  const svg = renderScene("請求書を点検する", { items: [paper, { t: "name", z: 1, x: 100, y: 210, text: "請求書" }] });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1120" height="640"/);
  for (const word of ["請求書を点検する", "スキルの前", "実行中", "実行後", "請求書"]) assert.ok(svg.includes(word), word);
  assert.doesNotMatch(svg, /url\(|<image|<script|href=/);
});

const invoice = (out) => ({ items: [{ ...paper, z: 3, out }] });
test("絵に描いた物の名前が、手順の出力の名前に無いと止める", () => {
  const got = checkOutputs("請求書を点検する", invoice("点検の結果"), ["点検の報告.html"], []);
  assert.deepEqual(got, ["目的の絵「請求書を点検する」: 絵に描いた物「点検の結果」: 同じ名前の出力が無い"]);
});
test("最終的なアウトプットが実行後の区画の形に無いと止める", () => {
  const got = checkOutputs("請求書を点検する", invoice("点検の報告.html"), ["点検の報告.html", "直した請求書"], ["直した請求書"]);
  assert.deepEqual(got, ["目的の絵「請求書を点検する」: 絵に描いた物「直した請求書」: 絵に入っていない"]);
});
test("出力の名前が合っていれば指摘がない", () => assert.deepEqual(checkOutputs("請求書を点検する", invoice("直した請求書"), ["直した請求書"], ["直した請求書"]), []));
test("出力を表さない形は out を持てない", () => assert.match(check({ t: "robot", z: 1, x: 50, y: 80, w: 60, h: 90, out: "直した請求書" }), /項目「out」を持てません/));
test("スキルの手順が無い目的の絵は、最初の区画が「作業の前」になる", () => {
  assert.ok(renderScene("例", { items: [paper] }, 0).includes(">作業の前<"));
  assert.ok(renderScene("例", { items: [paper] }, 2).includes(">スキルの前<"));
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
