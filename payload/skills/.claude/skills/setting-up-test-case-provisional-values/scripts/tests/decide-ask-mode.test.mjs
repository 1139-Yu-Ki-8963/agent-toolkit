#!/usr/bin/env node
// 目的: decide-ask-mode.mjs が、件数 4、5、10、11 の境で聞き方を決め、質問の文に材料と答えの書き方を持つかを確かめる
// 引数: なし
// 読むもの: ../decide-ask-mode.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from "node:test";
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
  const r = spawnSync("node", [join(scripts, script), ...args], { encoding: "utf8" });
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

function ask(count) {
  const d = mk();
  const 材料 = Array.from({ length: count }, (_, i) => ({ 仮の番号: i + 1, テストベースのどこが読めなかったか: `欠け${i + 1}`, 仮に決めた中身: `中身${i + 1}`, 確かめる相手: "作成者", "使うテストケースの ID": ["TC-001", "TC-002"] }));
  writeJson(d, "仮ごとの材料の一覧.json", { 版: "1", 材料 });
  const r = run("decide-ask-mode.mjs", [d]);
  assert.equal(r.code, 0, r.err);
  return JSON.parse(r.out);
}
test("聞き方の境は 4 件、5 件、10 件、11 件", () => {
  assert.equal(ask(1)["聞き方"], "4件まで");
  assert.equal(ask(4)["聞き方"], "4件まで");
  assert.equal(ask(5)["聞き方"], "5件から10件");
  assert.equal(ask(10)["聞き方"], "5件から10件");
  assert.equal(ask(11)["聞き方"], "11件以上");
  assert.equal(ask(11)["件数"], 11);
});
test("質問の文は、仮ごとの見出しと材料と、答えの書き方を持つ", () => {
  const q = ask(2)["質問の文"];
  for (const s of ["**仮-1**", "**仮-2**", "欠け2", "中身1", "確かめる相手: 作成者", "TC-001、TC-002", "答えの書き方", "仮-<番号>: <決めた値>", "すべて今は決めない", "決めた人: <名前>"]) {
    assert.ok(q.includes(s), s);
  }
  assert.ok(q.indexOf("**仮-2**") < q.indexOf("答えの書き方"));
});
test("材料の一覧がないと終了コード 1、引数がないと 2", () => {
  assert.equal(run("decide-ask-mode.mjs", [mk()]).code, 1);
  assert.equal(run("decide-ask-mode.mjs", []).code, 2);
});
