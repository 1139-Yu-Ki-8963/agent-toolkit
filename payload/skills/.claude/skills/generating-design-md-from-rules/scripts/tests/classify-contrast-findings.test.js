#!/usr/bin/env node
// 目的: classify-contrast-findings.js が、contrast-ratio の warning を 4 つに分け、合否と終了コードを出すことを確かめる。npm とネットワークを使わない
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の classify-contrast-findings.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "classify-contrast-findings.js");
const { parseHex, over, ratio, classify } = require(S);
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-classify-contrast-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));

const w = (p, t, b) => ({ severity: "warning", rule: "contrast-ratio", path: p, message: `textColor (${t}) on backgroundColor (${b}) has contrast ratio 1.00:1, below WCAG AA minimum of 4.5:1.` });
const lint = (findings, errors = 0) => ({ findings, summary: { errors, warnings: findings.length, infos: 0 } });

test("#RRGGBBAA の透明度を読む", () => {
  assert.strictEqual(parseHex("#ffffff0a").a, 10 / 255);
  assert.strictEqual(parseHex("#102030").a, 1);
  assert.strictEqual(parseHex("transparent"), null);
});

test("白と黒の比は 21:1", () => {
  assert.strictEqual(Math.round(ratio(parseHex("#ffffff"), parseHex("#000000"))), 21);
});

test("半透明の背景は、決まった背景に重ねて比を出し直し、4.5:1 以上なら道具の誤った警告とする", () => {
  const r = classify(lint([w("components.card", "#eeeeee", "#ffffff0a")]), null, [], "#102030");
  assert.strictEqual(r.items[0].category, "translucent");
  assert.ok(r.items[0].compositeRatio >= 4.5);
  assert.strictEqual(r.pass, true);
});

test("重ねても 4.5:1 より小さい半透明の背景は、出どころで分ける", () => {
  const f = w("components.x", "#ffffff", "#ffffff80");
  assert.strictEqual(classify(lint([f]), null, [], "#ffffff").items[0].category, "new");
  assert.strictEqual(classify(lint([f]), null, [lint([f])], "#ffffff").items[0].category, "rule-document");
});

test("既にある DESIGN.md と path と message が同じ警告は、既にある値とする", () => {
  const f = w("components.button-hot", "#ffffff", "#cc3344");
  const r = classify(lint([f]), lint([f]), [], "#102030");
  assert.strictEqual(r.items[0].category, "existing");
  assert.strictEqual(r.pass, true);
});

test("ルールの文書と path と message が同じ警告は、ルールの文書の値とする", () => {
  const f = w("components.badge-alert", "#ffffff", "#cc3344");
  const r = classify(lint([f]), lint([]), [lint([f])], "#102030");
  assert.strictEqual(r.items[0].category, "rule-document");
  assert.strictEqual(r.pass, true);
});

test("どこにもない組は、AI が作った組として不合格にする", () => {
  const r = classify(lint([w("components.y", "#777777", "#888888")]), lint([]), [lint([])], "#102030");
  assert.strictEqual(r.items[0].category, "new");
  assert.strictEqual(r.counts.new, 1);
  assert.strictEqual(r.pass, false);
});

test("errors が 1 以上なら不合格にする", () => {
  assert.strictEqual(classify(lint([], 1), null, [], "#102030").pass, false);
});

test("contrast-ratio でない警告は数えない", () => {
  const r = classify(lint([{ severity: "warning", rule: "orphaned-tokens", path: "colors.a", message: "x" }]), null, [], "#102030");
  assert.strictEqual(r.items.length, 0);
});

test("重ねる背景が不透明の #RRGGBB でないときは例外にする", () => {
  assert.throws(() => classify(lint([]), null, [], "#ffffff80"));
});

test("合格なら終了コード 0、AI が作った組があれば 1、引数が足りなければ 2", () => {
  const ok = path.join(D, "ok.json");
  const ng = path.join(D, "ng.json");
  fs.writeFileSync(ok, JSON.stringify(lint([w("components.p", "#eeeeee", "#ffffff0a")])));
  fs.writeFileSync(ng, JSON.stringify(lint([w("components.q", "#777777", "#888888")])));
  const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
  assert.strictEqual(run(["--draft", ok, "--backdrop", "#102030"]).status, 0);
  assert.strictEqual(run(["--draft", ng, "--backdrop", "#102030"]).status, 1);
  assert.strictEqual(run(["--draft", ok]).status, 2);
});
