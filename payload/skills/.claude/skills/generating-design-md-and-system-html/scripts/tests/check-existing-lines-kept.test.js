#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/check-existing-lines-kept.sql が、既にある行が同じ順で残っているかを比べ、終了コード 0、1、2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/まとめ.sql/check-existing-lines-kept.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const W = path.join(__dirname, "..", "../../共通/scripts/shared", "書き出す.mjs");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-existing-lines-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));

const run = (existing, draft) => spawnSync(process.execPath, [W, "決まり/まとめ.sql/check-existing-lines-kept.sql", ...(existing ? [`既存:=${existing}`] : []), ...(draft ? [`下書き:=${draft}`] : [])], { encoding: "utf8" });
// 行の配列を 2 つのファイルにして、残っていない行を受け取る。
function missingLines(existing, draft) {
  const e = path.join(D, "m-e.md");
  const d = path.join(D, "m-d.md");
  fs.writeFileSync(e, existing.join("\n") + "\n");
  fs.writeFileSync(d, draft.join("\n") + "\n");
  return JSON.parse(run(e, d).stdout).missing;
}

test("既にある行が同じ順で残り、間に行を追加しただけなら 0 行", () => {
  assert.deepStrictEqual(missingLines(["---", "a: 1", "---", "## Colors"], ["---", "version: alpha", "a: 1", "b: 2", "---", "## Colors", "### Colors-01: x"]), []);
});

test("変えた行と消した行を、既にある DESIGN.md の行の番号で出す", () => {
  assert.deepStrictEqual(missingLines(["a", "b", "c"], ["a", "B", "c"]), [{ line: 2, text: "b" }]);
  assert.deepStrictEqual(missingLines(["a", "b", "c"], ["a", "c"]), [{ line: 2, text: "b" }]);
});

test("同じ行が何度も出ても、数と順で比べる", () => {
  assert.deepStrictEqual(missingLines(["p: 1", "", "p: 1"], ["p: 1", ""]), [{ line: 3, text: "p: 1" }]);
});

test("順を入れ替えた行は、消えた行として出す", () => {
  assert.strictEqual(missingLines(["## Overview", "## Colors"], ["## Colors", "## Overview"]).length, 1);
});

test("すべて残れば終了コード 0、残らなければ 1、引数が足りなければ 2", () => {
  const e = path.join(D, "e.md");
  const ok = path.join(D, "ok.md");
  const ng = path.join(D, "ng.md");
  fs.writeFileSync(e, "a\nb\n");
  fs.writeFileSync(ok, "a\nx\nb\n");
  fs.writeFileSync(ng, "a\n");
  assert.strictEqual(run(e, ok).status, 0);
  assert.strictEqual(run(e, ng).status, 1);
  assert.strictEqual(run(e).status, 2);
});
