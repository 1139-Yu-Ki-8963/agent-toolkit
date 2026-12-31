#!/usr/bin/env node
// 目的: read-test-cases.mjs が、仮の件数、未決の件数、決めた仮の除外、仮ごとのテストケースの ID、元ファイルのハッシュ、終了コード 4 を契約どおりに出すかを確かめる
// 引数: なし
// 読むもの: ../read-test-cases.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { argv } from './呼び方.mjs';
import test from "node:test";
import { AJV_SKIP } from "../../../共通/scripts/tests/ajv-skip.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import { mkdtempSync, writeFileSync, rmSync, readFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { after } from "node:test";

export const scripts = fileURLToPath(new URL("..", import.meta.url));
const roots = [];
after(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
export function mk() {
  const d = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "prov-"));
  roots.push(d);
  return d;
}
export function run(script, args) {
  const r = spawnSync("node", argv(scripts, script, args), { encoding: "utf8" });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function tc(id, pre, prep, steps) {
  const slot = (n) => ({ 仮の番号: n });
  return { ID: id, 前提条件: { 実施する利用者: { 役割: "ログインしていない", ...slot([]) }, 開始する画面: { 名前: "入力画面", URL: "", ...slot(pre) }, 事前のデータ: { 内容: "空", ...slot([]) } }, 先に行うテストケース: [], 準備: prep, 手順: steps };
}
export function fixture() {
  const row = (n, mid) => ({ 番号: n, テストベースのどこが読めなかったか: `節 ${n} の欠け`, 仮に決めた中身: mid, 確かめる相手: "作成者", 指摘: "" });
  return {
    工程: "単体", テストベース: "x", 確かめる範囲: "x", テスト環境: "x",
    テストケース: [
      tc("TC-001", [1], "値: 17。", [{ 手順: "入れる(操作は仮-2)。", 期待結果: "" }, { 手順: "動かす。", 期待結果: "出る(場所は仮-3)。" }]),
      tc("TC-002", [10], "値: 18。", [{ 手順: "入れる。", 期待結果: "仮-10 の文が出る。" }]),
      tc("TC-003", [], "仮-1 の画面で行う。", [{ 手順: "入れる。", 期待結果: "" }]),
      tc("TC-004", [], "なし", [{ 手順: "入れる。", 期待結果: "" }]),
    ],
    節: { 仮に決めた点: [row(1, "名前で指す"), row(2, "操作を書かない"), row(3, "決めた: 画面の上(決めた人: 鈴木、決めた日: 2026-12-17。テストのために決めた値)"), row(10, "既定の値")] },
  };
}
export function writeJson(dir, name, obj) {
  const p = join(dir, name);
  writeFileSync(p, JSON.stringify(obj, null, 2) + "\n");
  return p;
}
export { readFileSync, writeFileSync, mkdirSync, join };

test("仮の件数、未決の件数、決めた仮、仮ごとの ID を出し、元の JSON を書き換えない", { skip: AJV_SKIP }, () => {
  const d = mk(); const p = writeJson(d, "テストケース-単体.json", fixture());
  const before = readFileSync(p);
  const r = run("read-test-cases.mjs", [p, d]);
  assert.equal(r.code, 0, r.err);
  const o = JSON.parse(r.out);
  assert.equal(o["仮の件数"], 4);
  assert.equal(o["未決の件数"], 3);
  assert.deepEqual(o["決めた仮の番号"], [3]);
  assert.deepEqual(o["仮ごとのテストケース"]["1"], ["TC-001", "TC-003"]);
  assert.deepEqual(o["仮ごとのテストケース"]["2"], ["TC-001"]);
  assert.deepEqual(o["仮ごとのテストケース"]["10"], ["TC-002"]);
  assert.deepEqual(readFileSync(p), before);
  assert.deepEqual(JSON.parse(readFileSync(join(d, "元のハッシュ.json"), "utf8")), { 版: "1", 元のハッシュ: createHash("sha256").update(before).digest("hex") });
});
test("仮-1 は仮-10 に当たらない", { skip: AJV_SKIP }, () => {
  const d = mk(); const p = writeJson(d, "a.json", fixture());
  const o = JSON.parse(run("read-test-cases.mjs", [p, d]).out);
  assert.ok(!o["仮ごとのテストケース"]["1"].includes("TC-002"));
});
test("未決が 0 件のとき終了コード 5 と標準エラーを出す", { skip: AJV_SKIP }, () => {
  const d = mk(); const f = fixture();
  f["節"]["仮に決めた点"] = f["節"]["仮に決めた点"].map((r) => ({ ...r, 仮に決めた中身: "決めた: 値(決めた人: a、決めた日: 2026-12-17。テストのために決めた値)" }));
  const r = run("read-test-cases.mjs", [writeJson(d, "a.json", f), d]);
  assert.equal(r.code, 5);
  assert.match(r.err, /理由: /);
  assert.equal(JSON.parse(r.out)["未決の件数"], 0);
});
test("引数がないと終了コード 2、JSON が壊れていると終了コード 1", () => {
  assert.equal(run("read-test-cases.mjs", []).code, 2);
  const d = mk(); writeFileSync(join(d, "b.json"), "{");
  const r = run("read-test-cases.mjs", [join(d, "b.json"), d]);
  assert.equal(r.code, 1);
  assert.match(r.err, /理由: /);
});
