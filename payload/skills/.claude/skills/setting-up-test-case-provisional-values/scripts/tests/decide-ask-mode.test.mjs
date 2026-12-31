#!/usr/bin/env node
// 目的: decide-ask-mode.mjs が、件数 4、5、10、11 の境で聞き方を決め、11 件以上を番号の順に 10 件ずつの組に分け、質問の文に仮ごとの材料と値が入る文と仮の種類と答えの書き方を持ち、聞く仮の番号を渡したときはその仮だけを聞くかを確かめる
// 引数: なし
// 読むもの: ../decide-ask-mode.mjs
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

function setupMaterials(count, over = {}) {
  const d = mk();
  const 材料 = Array.from({ length: count }, (_, i) => ({ 仮の番号: i + 1, テストベースのどこが読めなかったか: `欠け${i + 1}`, 仮に決めた中身: `中身${i + 1}`, 確かめる相手: "作成者", 指摘: "", "使うテストケースの ID": ["TC-001", "TC-002"], 値が入る文: `TC-001 の 期待結果「出る(場所は仮-${i + 1})。」`, ...(over[i + 1] || {}) }));
  writeJson(d, "仮ごとの材料の一覧.json", { 版: "1", 材料 });
  return d;
}
function ask(count, ...extra) {
  const d = setupMaterials(count);
  const r = run("decide-ask-mode.mjs", [d, ...extra]);
  assert.equal(r.code, 0, r.err);
  return JSON.parse(r.out);
}
test("聞き方の境は 4 件、5 件、10 件、11 件", { skip: AJV_SKIP }, () => {
  assert.equal(ask(1)["聞き方"], "4件まで");
  assert.equal(ask(4)["聞き方"], "4件まで");
  assert.equal(ask(5)["聞き方"], "5件から10件");
  assert.equal(ask(10)["聞き方"], "5件から10件");
  assert.equal(ask(11)["聞き方"], "11件以上");
  assert.equal(ask(11)["件数"], 11);
});
test("10 件までは質問の文 1 つ、11 件以上は番号の順に 10 件ずつの組ごとに質問の文を持つ", { skip: AJV_SKIP }, () => {
  assert.equal(ask(10)["質問の文の一覧"].length, 1);
  assert.deepEqual(ask(23)["質問の文の一覧"].map((x) => x["組の番号"]), [1, 2, 3]);
  const q = ask(23)["質問の文の一覧"].map((x) => x["質問の文"]);
  assert.equal(q.length, 3);
  // 質問の文のうち、塊の見出しの行だけから仮の番号を集め、本文の中の番号を拾わないため。
  const heads = (t) => [...t.matchAll(/^\*\*仮-(\d+)\*\*$/gm)].map((m) => Number(m[1]));
  assert.deepEqual(heads(q[0]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(heads(q[1]), [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  assert.deepEqual(heads(q[2]), [21, 22, 23]);
  assert.match(q[1], /2 組目で、全 3 組/);
  assert.ok(!/組目/.test(ask(5)["質問の文の一覧"][0]["質問の文"]), "1 組だけのときは組の説明を持たない");
});
test("質問の文は、仮ごとの見出しと材料と値が入る文と仮の種類と、答えの書き方を持つ", { skip: AJV_SKIP }, () => {
  const q = ask(2)["質問の文の一覧"][0]["質問の文"];
  for (const s of ["**仮-1**", "**仮-2**", "欠け2", "中身1", "確かめる相手: 作成者", "TC-001、TC-002", "- 値が入る文: TC-001 の 期待結果「出る(場所は仮-1)。」", "答えの書き方", "仮-<番号>: <決めた値>", "値は、文の「仮-<番号>」の所にそのまま入る語句で書く。", "すべて今は決めない", "決めた人: <名前>", "書かなかった仮は、今は決めない仮になる。"]) {
    assert.ok(q.includes(s), s);
  }
  assert.ok(!q.includes("上のすべての仮に、答えを書く。"));
  assert.ok(q.indexOf("**仮-2**") < q.indexOf("答えの書き方"));
});
test("仮の種類: 確かめる相手が「テストを行う人」の仮と、それ以外の仮(指摘の番号あり、なし)", { skip: AJV_SKIP }, () => {
  const d = setupMaterials(3, { 1: { 確かめる相手: "テストを行う人" }, 2: { 確かめる相手: "画面定義書の作成者", 指摘: "指摘-4" }, 3: { 確かめる相手: "画面定義書の作成者", 指摘: "" } });
  const r = run("decide-ask-mode.mjs", [d]);
  assert.equal(r.code, 0, r.err);
  const q = JSON.parse(r.out)["質問の文の一覧"][0]["質問の文"];
  assert.ok(q.includes("- 仮の種類: テストを行うときに決める具体の値\n"));
  assert.ok(q.includes("- 仮の種類: テストベースに書かれていない仕様。決めた値はテストのための値で、テストベースへの指摘-4 は残る。画面定義書の作成者 に確かめる。"));
  assert.ok(q.includes("- 仮の種類: テストベースに書かれていない仕様。決めた値はテストのための値で、画面定義書の作成者 に確かめる。"));
});
test("--仮 で聞く仮の番号を渡すと、その仮だけを聞き、聞き方も件数で決まる", { skip: AJV_SKIP }, () => {
  const o = ask(15, "--仮", "13,2");
  assert.equal(o["件数"], 2);
  assert.equal(o["聞き方"], "4件まで");
  // 質問の文のうち、塊の見出しの行だけから仮の番号を集め、本文の中の番号を拾わないため。
  const heads = [...o["質問の文の一覧"][0]["質問の文"].matchAll(/^\*\*仮-(\d+)\*\*$/gm)].map((m) => Number(m[1]));
  assert.deepEqual(heads, [2, 13]);
  const d = setupMaterials(3);
  assert.equal(run("decide-ask-mode.mjs", [d, "--仮", "9"]).code, 2, "材料にない番号は 2");
  assert.equal(run("decide-ask-mode.mjs", [d, "--仮", "a"]).code, 2, "形が違う並びは 2");
});
test("聞いた組の一覧: 組の番号と聞いた仮の番号を書く。--仮 のときは前の組に追加して番号を続け、渡さないときは作り直す", { skip: AJV_SKIP }, () => {
  const d = setupMaterials(23);
  const read = () => JSON.parse(readFileSync(join(d, "聞いた組の一覧.json"), "utf8"));
  let r = run("decide-ask-mode.mjs", [d]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(read()["聞いた組"].map((g) => [g["組の番号"], g["仮の番号"].length]), [[1, 10], [2, 10], [3, 3]]);
  r = run("decide-ask-mode.mjs", [d, "--仮", "5,15"]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(JSON.parse(r.out)["質問の文の一覧"].map((x) => x["組の番号"]), [4]);
  assert.deepEqual(read()["聞いた組"].map((g) => g["組の番号"]), [1, 2, 3, 4]);
  assert.deepEqual(read()["聞いた組"][3]["仮の番号"], [5, 15]);
  r = run("decide-ask-mode.mjs", [d]);
  assert.deepEqual(read()["聞いた組"].map((g) => g["組の番号"]), [1, 2, 3], "--仮 なしで作り直す");
});
test("材料の一覧がないと終了コード 1、形に外れても 1、引数がないと 2", { skip: AJV_SKIP }, () => {
  assert.equal(run("decide-ask-mode.mjs", [mk()]).code, 1);
  const d = mk();
  writeJson(d, "仮ごとの材料の一覧.json", { 版: "1", 材料: [{ 仮の番号: 1 }] });
  assert.equal(run("decide-ask-mode.mjs", [d]).code, 1);
  assert.equal(run("decide-ask-mode.mjs", []).code, 2);
});
