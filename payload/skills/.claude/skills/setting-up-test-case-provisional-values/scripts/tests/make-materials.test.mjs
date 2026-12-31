#!/usr/bin/env node
// 目的: make-materials.mjs が、未決で使える決定にない仮だけの材料を、指摘の欄と値が入る文を付けて番号順に書き、材料が 0 件のとき終了コード 5 になり、形に外れる使える決定の一覧で止まるかを確かめる
// 引数: なし
// 読むもの: ../make-materials.mjs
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

function setup(carried) {
  const d = mk(); const p = writeJson(d, "a.json", fixture());
  writeJson(d, "使える決定の一覧.json", { 版: "1", 使える決定: carried, 使えなかった: [] });
  return { d, p };
}
test("未決で使える決定にない仮だけを、番号順に、使うテストケースの ID 付きで書く", { skip: AJV_SKIP }, () => {
  const s = setup([{ 仮の番号: 2, 決めた値: "x", 決めた人: "鈴木", 決めた日: "2026-12-10" }]);
  const r = run("make-materials.mjs", [s.p, s.d]);
  assert.equal(r.code, 0, r.err);
  assert.equal(JSON.parse(r.out)["件数"], 2);
  const m = JSON.parse(readFileSync(join(s.d, "仮ごとの材料の一覧.json"), "utf8"))["材料"];
  assert.deepEqual(m.map((x) => x["仮の番号"]), [1, 10]);
  assert.deepEqual(m[0]["使うテストケースの ID"], ["TC-001", "TC-003"]);
  assert.deepEqual(m[1]["使うテストケースの ID"], ["TC-002"]);
  assert.equal(m[0]["確かめる相手"], "作成者");
  assert.equal(m[0]["指摘"], "");
  // 値が入る文: 使うテストケースのうち ID の最も小さいものの、前提条件、準備、手順、期待結果の順で最初に見つかった文
  assert.equal(m[0]["値が入る文"], "TC-003 の 準備「仮-1 の画面で行う。」");
  assert.equal(m[1]["値が入る文"], "TC-002 の 期待結果「仮-10 の文が出る。」");
});
test("材料が 0 件なら終了コード 5 で、材料の一覧を空で書く", { skip: AJV_SKIP }, () => {
  const s = setup([1, 2, 10].map((n) => ({ 仮の番号: n, 決めた値: "x", 決めた人: "a", 決めた日: "2026-12-10" })));
  const r = run("make-materials.mjs", [s.p, s.d]);
  assert.equal(r.code, 5);
  assert.equal(JSON.parse(r.out)["件数"], 0);
  assert.deepEqual(JSON.parse(readFileSync(join(s.d, "仮ごとの材料の一覧.json"), "utf8"))["材料"], []);
});
test("使える決定の一覧がないと終了コード 1、引数がないと 2", { skip: AJV_SKIP }, () => {
  const d = mk(); const p = writeJson(d, "a.json", fixture());
  const r = run("make-materials.mjs", [p, d]);
  assert.equal(r.code, 1); assert.match(r.err, /理由: /);
  assert.equal(run("make-materials.mjs", []).code, 2);
});
test("形に外れる使える決定の一覧(中間の JSON)を読む直前に、終了コード 1 で止まる", { skip: AJV_SKIP }, () => {
  const d = mk(); const p = writeJson(d, "a.json", fixture());
  writeJson(d, "使える決定の一覧.json", { 版: "1", 使える決定: [{ 仮の番号: 2 }], 使えなかった: [] });
  const r = run("make-materials.mjs", [p, d]);
  assert.equal(r.code, 1); assert.match(r.err, /理由: /);
});
