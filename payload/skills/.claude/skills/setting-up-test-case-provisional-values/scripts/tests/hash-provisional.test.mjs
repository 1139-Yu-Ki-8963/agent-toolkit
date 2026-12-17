#!/usr/bin/env node
// 目的: hash-provisional.mjs の中身のハッシュ、識別、仮を使うテストケースの拾い方が、契約どおりかを確かめる
// 引数: なし
// 読むもの: ../hash-provisional.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  canonicalJson, contentHash, identifier, isDecided, provisionalRows, usingTestCases, usesProvisional,
} from "../hash-provisional.mjs";

const slot = (n) => ({ 仮の番号: n });
function tc(id, pre, prep, steps) {
  return { ID: id, 前提条件: { 実施する利用者: { 役割: "ログインしていない", ...slot([]) }, 開始する画面: { 名前: "入力画面", URL: "", ...slot(pre) }, 事前のデータ: { 内容: "空", ...slot([]) } }, 先に行うテストケース: [], 準備: prep, 手順: steps };
}
function fixture() {
  const row = (n, mid) => ({ 番号: n, テストベースのどこが読めなかったか: `節 ${n} の欠け`, 仮に決めた中身: mid, 確かめる相手: "作成者", 指摘: "" });
  return {
    工程: "単体",
    テストケース: [
      tc("TC-001", [1], "値: 17。", [{ 手順: "入れる(操作は仮-2)。", 期待結果: "" }, { 手順: "動かす。", 期待結果: "出る(場所は仮-3)。" }]),
      tc("TC-002", [10], "値: 18。", [{ 手順: "入れる。", 期待結果: "仮-10 の文が出る。" }]),
      tc("TC-003", [], "仮-1 の画面で行う。", [{ 手順: "入れる。", 期待結果: "" }]),
    ],
    節: { 仮に決めた点: [row(1, "名前で指す"), row(2, "操作を書かない"), row(3, "決めた: 画面の上(決めた人: 鈴木、決めた日: 2026-12-17。テストのために決めた値)"), row(10, "既定の値")] },
  };
}
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
const hashOf = (obj) => createHash("sha256").update(JSON.stringify(sorted(obj))).digest("hex");

test("中身のハッシュは、契約の形の JSON の sha256 になる", () => {
  const f = fixture();
  const row = f["節"]["仮に決めた点"][1];
  const t = f["テストケース"][0];
  const expected = hashOf({
    節の行: { 番号: 2, テストベースのどこが読めなかったか: row["テストベースのどこが読めなかったか"], 仮に決めた中身: row["仮に決めた中身"], 確かめる相手: row["確かめる相手"] },
    テストケース: [{ ID: "TC-001", 前提条件: t["前提条件"], 準備: t["準備"], 手順: t["手順"] }],
  });
  assert.equal(contentHash(f, 2), expected);
  assert.match(expected, /^[0-9a-f]{64}$/);
  assert.equal(contentHash(f, 3), null);
  assert.equal(contentHash(f, 99), null);
  assert.equal(identifier(2, expected), hashOf({ 仮の番号: 2, 中身のハッシュ: expected }).slice(0, 16));
  assert.equal(canonicalJson({ b: 1, a: [{ d: 1, c: 2 }] }), '{"a":[{"c":2,"d":1}],"b":1}');
});

test("自分の仮の中身を変えるとハッシュが変わり、別の仮を変えても変わらない", () => {
  const h = contentHash(fixture(), 2);
  const g = fixture();
  g["節"]["仮に決めた点"][3]["仮に決めた中身"] = "別";
  assert.equal(contentHash(g, 2), h);
  g["節"]["仮に決めた点"][1]["仮に決めた中身"] = "別";
  assert.notEqual(contentHash(g, 2), h);
});

test("仮を使うテストケースは、番号の配列と語「仮-n」の両方で拾い、仮-1 は仮-10 に当たらない", () => {
  const f = fixture();
  assert.deepEqual(usingTestCases(f, 1).map((x) => x.ID), ["TC-001", "TC-003"]);
  assert.deepEqual(usingTestCases(f, 10).map((x) => x.ID), ["TC-002"]);
  assert.equal(usesProvisional(f["テストケース"][1], 1), false);
});

test("決めた仮は、「決めた: 」で始まる行だけである", () => {
  const rows = provisionalRows(fixture());
  assert.deepEqual(rows.filter(isDecided).map((r) => r["番号"]), [3]);
});
