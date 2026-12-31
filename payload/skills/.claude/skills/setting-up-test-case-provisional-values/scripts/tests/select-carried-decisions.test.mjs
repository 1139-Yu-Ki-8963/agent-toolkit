#!/usr/bin/env node
// 目的: select-carried-decisions.mjs が、前の回の決定を、同じ仮だけ使い、節から消えた仮とハッシュの違う記録を使わず、壊れた記録で終了コード 1 になるかを確かめる
// 引数: なし
// 読むもの: ../select-carried-decisions.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { argv } from './呼び方.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import { AJV_SKIP } from "../../../共通/scripts/tests/ajv-skip.mjs";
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

function setup(records) {
  const d = mk(); const out = join(d, "out"); const tmp = join(d, "tmp"); mkdirSync(out); mkdirSync(tmp);
  const p = writeJson(d, "テストケース-単体.json", fixture());
  if (records) writeJson(out, "決めた記録-単体.json", records);
  return { d, out, tmp, p };
}
// fixture() の仮 2 の中身のハッシュと、識別(決まり/仮の共通.sql の 中身 と 識別 と同じ値)
const HASH = { 2: "e0b6d16e01d244efce8a8b318c44ed09af4a5d1930c929c4b96b960eade4123d" };
const ID = {"2":"bd538e293471c796","a":"708951fb7f5de615","b":"5011942e747ba701"};
function record(n, value, num, hash = HASH[n]) {
  return { 識別: ID[hash === HASH[2] ? 2 : hash[0]], 番号: num, 仮の番号: n, 決めた値: value, 決めた人: "鈴木", 決めた日: "2026-12-10", 中身のハッシュ: hash };
}
const read = (tmp) => JSON.parse(readFileSync(join(tmp, "使える決定の一覧.json"), "utf8"));
test("同じ仮は使える決定になり、同じ仮に複数あれば番号が最大のものを使う", { skip: AJV_SKIP }, async () => {
  const s = setup({ 版: "1", 工程: "単体", 決めた記録: [record(2, "古い", "D001"), record(2, "新しい", "D002")] });
  const r = run("select-carried-decisions.mjs", [s.p, s.out, s.tmp]);
  assert.equal(r.code, 0, r.err);
  const o = JSON.parse(r.out);
  assert.equal(o["使える決定の件数"], 1);
  assert.equal(o["使えなかった件数"], 0);
  assert.equal(o["前の回の記録"], join(s.out, "決めた記録-単体.json"));
  assert.deepEqual(read(s.tmp)["使える決定"], [{ 仮の番号: 2, 決めた値: "新しい", 決めた人: "鈴木", 決めた日: "2026-12-10" }]);
});
test("仮が節から消えた記録と、決めた仮の記録は使わない", { skip: AJV_SKIP }, async () => {
  const bad = record(2, "x", "D001", "a".repeat(64));
  const s = setup({ 版: "1", 工程: "単体", 決めた記録: [{ ...bad, 仮の番号: 77 }, { ...bad, 仮の番号: 3, 番号: "D002" }] });
  assert.equal(run("select-carried-decisions.mjs", [s.p, s.out, s.tmp]).code, 0);
  const o = read(s.tmp);
  assert.equal(o["使える決定"].length, 0);
  assert.deepEqual(o["使えなかった"], [{ 仮の番号: 3, 理由: "節に残っていない" }, { 仮の番号: 77, 理由: "節に残っていない" }]);
});
test("ハッシュが違う記録は使わない", { skip: AJV_SKIP }, async () => {
  const s = setup({ 版: "1", 工程: "単体", 決めた記録: [record(1, "x", "D001", "b".repeat(64))] });
  const r = run("select-carried-decisions.mjs", [s.p, s.out, s.tmp]);
  assert.equal(r.code, 0);
  assert.deepEqual(read(s.tmp)["使えなかった"], [{ 仮の番号: 1, 理由: "ハッシュが違う" }]);
  assert.equal(JSON.parse(r.out)["使えなかった件数"], 1);
});
test("記録なしなら 0 件で、JSON があるフォルダの記録を探す", { skip: AJV_SKIP }, async () => {
  const s = setup(null);
  const r = run("select-carried-decisions.mjs", [s.p, s.out, s.tmp]);
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(r.out)["前の回の記録"], "前の回の記録なし");
  assert.equal(read(s.tmp)["使える決定"].length, 0);
  writeJson(s.d, "決めた記録-単体.json", { 版: "1", 工程: "単体", 決めた記録: [record(2, "同じ場所", "D001")] });
  const r2 = run("select-carried-decisions.mjs", [s.p, s.out, s.tmp]);
  assert.equal(JSON.parse(r2.out)["使える決定の件数"], 1);
  assert.equal(JSON.parse(r2.out)["前の回の記録"], join(s.d, "決めた記録-単体.json"));
});
test("記録が壊れている、または形に外れると終了コード 1", { skip: AJV_SKIP }, () => {
  const s = setup(null);
  writeFileSync(join(s.out, "決めた記録-単体.json"), "{壊れ");
  let r = run("select-carried-decisions.mjs", [s.p, s.out, s.tmp]);
  assert.equal(r.code, 1); assert.match(r.err, /理由: /);
  writeJson(s.out, "決めた記録-単体.json", { 版: "1", 工程: "単体", 決めた記録: [{ 番号: "X" }] });
  r = run("select-carried-decisions.mjs", [s.p, s.out, s.tmp]);
  assert.equal(r.code, 1);
  assert.equal(run("select-carried-decisions.mjs", []).code, 2);
});
