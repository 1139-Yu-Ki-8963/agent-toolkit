#!/usr/bin/env node
// 目的: 決まり/仮の共通.sql の中身のハッシュ、識別、仮を使うテストケースの拾い方、仮の値が入る文の探し方が、契約どおりかを、書き手(聞く材料、記録の追記)の出力で確かめる
// 引数: なし
// 読むもの: このスキルの決まりとスクリプト(テストで実行する)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { argv } from "./呼び方.mjs";
import { AJV_SKIP } from "../../../共通/scripts/tests/ajv-skip.mjs";

const scripts = fileURLToPath(new URL("..", import.meta.url));
const roots = [];
after(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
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

function setup(json) {
  const d = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "common-")); roots.push(d);
  const tmp = join(d, "tmp"), out = join(d, "out"); mkdirSync(tmp); mkdirSync(out);
  const p = join(d, "テストケース-単体.json"); writeFileSync(p, JSON.stringify(json));
  writeFileSync(join(tmp, "使える決定の一覧.json"), JSON.stringify({ 版: "1", 使える決定: [], 使えなかった: [] }));
  return { d, tmp, out, p };
}
const run = (name, args) => spawnSync(process.execPath, argv(scripts, name, args), { encoding: "utf8" });
function materials(json) {
  const s = setup(json);
  const r = run("make-materials.mjs", [s.p, s.tmp]);
  assert.equal(r.status, 0, r.stderr);
  return Object.fromEntries(JSON.parse(readFileSync(join(s.tmp, "仮ごとの材料の一覧.json"), "utf8")).材料.map((m) => [m.仮の番号, m]));
}
function append(json, n) {
  const s = setup(json);
  writeFileSync(join(s.tmp, "決めた値の一覧.json"), JSON.stringify({ 版: "1", 決めた値: [{ 仮の番号: n, 決めた値: "v", 決めた人: "a", 決めた日: "2026-12-01", 由来: "今回の答え" }], 今は決めない: [] }));
  const r = run("append-records.mjs", [s.p, s.tmp, s.out]);
  return { r, rec: r.status === 0 ? JSON.parse(readFileSync(join(s.tmp, "書く中身", "決めた記録-単体.json"), "utf8")).決めた記録[0] : null };
}
const hashIn = (json, n) => append(json, n).rec.中身のハッシュ;

test("中身のハッシュは、契約の形の JSON の sha256 になる", { skip: AJV_SKIP }, () => {
  const f = fixture();
  const row = f.節.仮に決めた点[1];
  const t = f.テストケース[0];
  const expected = hashOf({
    節の行: { 番号: 2, テストベースのどこが読めなかったか: row.テストベースのどこが読めなかったか, 仮に決めた中身: row.仮に決めた中身, 確かめる相手: row.確かめる相手 },
    テストケース: [{ ID: "TC-001", 前提条件: t.前提条件, 準備: t.準備, 手順: t.手順 }],
  });
  const { rec } = append(f, 2);
  assert.equal(rec.中身のハッシュ, expected);
  assert.equal(rec.識別, hashOf({ 仮の番号: 2, 中身のハッシュ: expected }).slice(0, 16));
  assert.match(append(f, 3).r.stderr, /仮 3 は既に決めた仮/);
  assert.match(append(f, 99).r.stderr, /仮 99 が節「仮に決めた点」にない/);
});

test("自分の仮の中身を変えるとハッシュが変わり、別の仮を変えても変わらない", { skip: AJV_SKIP }, () => {
  const h = hashIn(fixture(), 2);
  const g = fixture();
  g.節.仮に決めた点[3].仮に決めた中身 = "別";
  assert.equal(hashIn(g, 2), h);
  g.節.仮に決めた点[1].仮に決めた中身 = "別";
  assert.notEqual(hashIn(g, 2), h);
});

test("仮を使うテストケースは、番号の配列と語「仮-n」の両方で拾い、仮-1 は仮-10 に当たらない。決めた仮は材料にしない", { skip: AJV_SKIP }, () => {
  const m = materials(fixture());
  assert.deepEqual(m[1]["使うテストケースの ID"], ["TC-001", "TC-003"]);
  assert.deepEqual(m[10]["使うテストケースの ID"], ["TC-002"]);
  assert.deepEqual(Object.keys(m), ["1", "2", "10"]);
});

test("値が入る文: ID の最も小さい使うテストケースから、前提条件、準備、手順、期待結果の順で最初の文", { skip: AJV_SKIP }, () => {
  const f = fixture();
  f.テストケース[1].手順[0].期待結果 = "仮-10 の文が出る。";
  const m = materials(f);
  assert.equal(m[1].値が入る文, "TC-003 の 準備「仮-1 の画面で行う。」");
  assert.equal(m[2].値が入る文, "TC-001 の 手順「入れる(操作は仮-2)。」");
  assert.equal(m[10].値が入る文, "TC-002 の 期待結果「仮-10 の文が出る。」");
  const g = fixture();
  g.テストケース[2].前提条件.事前のデータ.内容 = "仮-1 のデータ";
  assert.equal(materials(g)[1].値が入る文, "TC-003 の 前提条件「仮-1 のデータ」");
  const h = fixture();
  h.テストケース[0].手順 = [{ 手順: "動かす。", 期待結果: "仮-2 が出る。" }, { 手順: "仮-2 を入れる。", 期待結果: "" }];
  assert.equal(materials(h)[2].値が入る文, "TC-001 の 手順「仮-2 を入れる。」");
});

test("値が入る文: 文がなく開始する画面の URL が空なら URL に入る旨、前提条件の番号だけなら入らない旨", { skip: AJV_SKIP }, () => {
  const f = fixture();
  f.テストケース[2].準備 = "なし";
  assert.equal(materials(f)[1].値が入る文, "TC-001 の 開始する画面の URL(値がそのまま URL になる)");
  f.テストケース[0].前提条件.開始する画面.URL = "/x";
  assert.equal(materials(f)[1].値が入る文, "なし(前提条件の仮の番号だけで使われ、値は文に入らない)");
});
