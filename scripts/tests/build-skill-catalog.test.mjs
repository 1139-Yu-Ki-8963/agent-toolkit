// --check が、catalog/データ/ の関連の食い違いと、物の表の食い違いを止めるかを確かめる。
// データのフォルダを一時フォルダに写して 1 つのファイルの 1 か所だけ壊し、環境変数 CATALOG_DATA_DIR で渡す。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const script = path.join(root, "scripts/build-skill-catalog.mjs");
const dataDir = path.join(root, "catalog/データ");

function checkWith(edit, file = "スキルの関連.json") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-data-"));
  for (const f of fs.readdirSync(dataDir)) fs.copyFileSync(path.join(dataDir, f), path.join(dir, f));
  if (edit) {
    const p = path.join(dir, file);
    const j = JSON.parse(fs.readFileSync(p, "utf8"));
    edit(j);
    fs.writeFileSync(p, JSON.stringify(j));
  }
  const r = spawnSync(process.execPath, [script, "--check"], { env: { ...process.env, CATALOG_DATA_DIR: dir }, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  return { code: r.status, out: r.stdout + r.stderr };
}

test("今のデータは --check を通る", () => {
  const r = checkWith(null);
  assert.equal(r.code, 0, r.out);
});

test("出す側の表「最終出力」にない output を止める", () => {
  const r = checkWith((j) => { j.relations[0].output = "ない出力の名前"; });
  assert.equal(r.code, 1);
  assert.match(r.out, /表「最終出力」の名前にありません/);
});

test("4 つの種類のどれでもない kind を止める", () => {
  const r = checkWith((j) => { j.relations[0].kind = "呼び出し"; });
  assert.equal(r.code, 1);
  assert.match(r.out, /のどれでもありません/);
});

test("種類「戻る」のほかの関連の輪を止める", () => {
  const r = checkWith((j) => {
    const a = j.relations.find((x) => x.kind === "受け渡し");
    j.relations.push({ ...a, from: a.to, to: a.from, output: a.output, kind: "次に使う" });
  });
  assert.equal(r.code, 1);
  assert.match(r.out, /輪になっています/);
});

test("種類「戻る」の輪は止めない", () => {
  const r = checkWith((j) => {
    const a = j.relations.find((x) => x.kind === "受け渡し");
    j.relations.push({ ...a, from: a.to, to: a.from, output: a.output, kind: "戻る" });
  });
  assert.notEqual(r.out.includes("輪になっています"), true, r.out);
});

test("流れの外から受け取るのに、つながる目的を挙げていない目的を止める", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-data-"));
  for (const f of fs.readdirSync(dataDir)) fs.copyFileSync(path.join(dataDir, f), path.join(dir, f));
  const p = path.join(dir, "目的.json");
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  for (const d of j.domains) for (const g of d.goals) if (g.name === "E2E テストを流す") delete g.after;
  fs.writeFileSync(p, JSON.stringify(j));
  const r = spawnSync(process.execPath, [script, "--check"], { env: { ...process.env, CATALOG_DATA_DIR: dir }, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /after に挙げていません/);
});

test("流れのスキルの出力にない名前を finals に持つ目的を止める", () => {
  const r = checkWith((j) => { j.domains[0].goals.find((g) => g.name === "E2E テストを流す").finals = ["ない出力の名前"]; }, "目的.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /finals の/);
});

test("種類の表にない kind の物を止める", () => {
  const r = checkWith((j) => { j.items[0].kind = "道具"; }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /物\.json の .+: 値を決める表にない値を持っています/);
});

test("工程の表にない工程に置いた物を止める", () => {
  const r = checkWith((j) => { const it = j.items.find((x) => x.phases.length); it.phases.push("設計"); }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /phases の「設計」: 値を決める表にない値を持っています/);
});

test("重なる id の物を止める", () => {
  const r = checkWith((j) => { j.items.push({ ...j.items[0] }); }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /名前か id が重なっています/);
});

test("全工程にも、どの工程にも置かれていない物を止める", () => {
  const r = checkWith((j) => { const it = j.items.find((x) => x.src !== "自作"); it.allPhases = false; it.phases = []; }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /全工程\(allPhases\)にも、どの工程\(phases\)にも置かれていません/);
});

test("印の字を持つのに見せ方を持たない出どころを止める", () => {
  const r = checkWith((j) => { j.srcs.find((s) => s.mark).look = null; }, "出どころ.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /出どころ\.json の .+: 項目の組み合わせが決まりに合いません/);
});
