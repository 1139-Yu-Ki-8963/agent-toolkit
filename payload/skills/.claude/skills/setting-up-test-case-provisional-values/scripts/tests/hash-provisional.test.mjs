#!/usr/bin/env node
// 目的: hash-provisional.mjs の中身のハッシュ、識別、仮を使うテストケースの拾い方、仮の値が入る文の探し方、中間の JSON を形のファイルで確かめる処理が、契約どおりかを確かめる
// 引数: なし
// 読むもの: ../hash-provisional.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from "node:test";
import { AJV_SKIP } from "./ajv-skip.mjs";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  canonicalJson, checkFileShape, contentHash, identifier, isDecided, provisionalRows, usingTestCases, usesProvisional, valueSentence,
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
// 欄の順が違うだけの JSON で、ハッシュが変わらないようにするため。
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

test("値が入る文: ID の最も小さい使うテストケースから、前提条件、準備、手順、期待結果の順で最初の文", () => {
  const f = fixture();
  assert.equal(valueSentence(f, 1), "TC-003 の 準備「仮-1 の画面で行う。」");
  assert.equal(valueSentence(f, 2), "TC-001 の 手順「入れる(操作は仮-2)。」");
  assert.equal(valueSentence(f, 3), "TC-001 の 期待結果「出る(場所は仮-3)。」");
  assert.equal(valueSentence(f, 10), "TC-002 の 期待結果「仮-10 の文が出る。」");
  // 前提条件の文が準備より先
  const g = fixture();
  g["テストケース"][2]["前提条件"]["事前のデータ"]["内容"] = "仮-1 のデータ";
  assert.equal(valueSentence(g, 1), "TC-003 の 前提条件「仮-1 のデータ」");
  // 手順の文は、期待結果の文より先(手順が後の行でも)
  const h = fixture();
  h["テストケース"][0]["手順"] = [{ 手順: "動かす。", 期待結果: "仮-5 が出る。" }, { 手順: "仮-5 を入れる。", 期待結果: "" }];
  assert.equal(valueSentence(h, 5), "TC-001 の 手順「仮-5 を入れる。」");
});

test("値が入る文: 文がなく開始する画面の URL が空なら URL に入る旨、前提条件の番号だけなら入らない旨", () => {
  const f = fixture();
  f["テストケース"][0]["前提条件"]["開始する画面"]["仮の番号"] = [1];
  f["テストケース"][2]["準備"] = "なし";
  assert.equal(valueSentence(f, 1), "TC-001 の 開始する画面の URL(値がそのまま URL になる)");
  f["テストケース"][0]["前提条件"]["開始する画面"]["URL"] = "/x";
  assert.equal(valueSentence(f, 1), "なし(前提条件の仮の番号だけで使われ、値は文に入らない)");
});

test("checkFileShape: 形に合う中間の JSON は通り、外れる JSON は終了コード 1 と標準エラーの 2 行で止まる", { skip: AJV_SKIP }, () => {
  const dir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "hash-provisional-shape-"));
  try {
    const mod = fileURLToPath(new URL("../hash-provisional.mjs", import.meta.url));
    const call = (name, doc) => {
      const p = join(dir, "x.json");
      writeFileSync(p, JSON.stringify(doc));
      return spawnSync("node", ["--input-type=module", "-e", `import { checkFileShape } from ${JSON.stringify("file://" + mod)}; checkFileShape(${JSON.stringify(name)}, ${JSON.stringify(p)});`], { encoding: "utf8" });
    };
    assert.equal(call("元のハッシュ", { 版: "1", 元のハッシュ: "a".repeat(64) }).status, 0);
    assert.equal(call("使える決定の一覧", { 版: "1", 使える決定: [], 使えなかった: [{ 仮の番号: 1, 理由: "節に残っていない" }] }).status, 0);
    assert.equal(call("仮ごとの材料の一覧", { 版: "1", 材料: [] }).status, 0);
    for (const [name, bad] of [["元のハッシュ", { 版: "1", 元のハッシュ: "x" }], ["使える決定の一覧", { 版: "1", 使える決定: [], 使えなかった: [{ 仮の番号: 1, 理由: "不明" }] }], ["仮ごとの材料の一覧", { 版: "1", 材料: [], 余分: 1 }]]) {
      const r = call(name, bad);
      assert.equal(r.status, 1, name);
      assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
    }
    assert.equal(typeof checkFileShape, "function");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
