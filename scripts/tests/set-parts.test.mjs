// セットの名前、公式のプラグインの案内、規約のダウンロードが、2 つのページにそろって出るかを確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { SETS, labelOf, pluginsOf, rulesOf } from "../set-parts.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const payload = path.join(root, "payload");
const json = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
const goals = json("catalog/データ/目的.json").goals, items = json("catalog/データ/物.json").items, folders = json("scripts/skill-catalog.json").folders;
const list = fs.readFileSync(path.join(payload, "スキルと規約の一覧.html"), "utf8"), down = fs.readFileSync(path.join(payload, "スキルのダウンロード.html"), "utf8");
const goal = (n) => goals.find((g) => g.name === n);

test("すべての目的がセットの名前を持ち、名前は重ならない", () => {
  assert.deepEqual(goals.filter((g) => !SETS[g.name]).map((g) => g.name), []);
  assert.equal(new Set(goals.map((g) => labelOf(g.name))).size, goals.length);
});

test("公式のプラグインは、公式のリンクと入れ方の 1 行を、2 つのページに持つ", () => {
  const all = goals.flatMap((g) => pluginsOf(g, items));
  assert.deepEqual(all.map((p) => p.id).sort(), ["commit-commands", "feature-dev"]);
  for (const p of all) for (const html of [list, down]) { assert.ok(html.includes(p.url)); assert.ok(html.includes(p.install)); }
});

test("規約を挙げるすべての目的が、規約のダウンロードを持ち、保存するファイルがある", () => {
  for (const g of goals.filter((x) => x.rules?.length)) {
    const r = rulesOf(g, folders, payload);
    assert.ok(r, g.name); assert.equal(r.ja.length, g.rules.length, g.name);
    assert.ok(fs.existsSync(path.join(payload, r.href)), r.href);
    assert.ok(list.includes(r.href) && down.includes(r.href), `${r.href} がページにない`);
  }
  assert.equal(rulesOf(goal("テストケースを作る"), folders, payload), null);
});

test("Mac の置き方の 1 行が、保存した規約を ~/.claude/rules に置く", () => {
  for (const g of goals.filter((x) => x.rules?.length)) {
    const r = rulesOf(g, folders, payload), home = fs.mkdtempSync(path.join(os.tmpdir(), "rules-home-"));
    fs.mkdirSync(path.join(home, "Downloads")); fs.copyFileSync(path.join(payload, r.href), path.join(home, "Downloads", r.file));
    const run = spawnSync("bash", ["-c", r.mac], { env: { ...process.env, HOME: home }, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    for (const [rel, abs] of r.files ?? [[r.file, path.join(payload, r.href)]]) assert.ok(fs.readFileSync(path.join(home, ".claude/rules", rel)).equals(fs.readFileSync(abs)), rel);
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("スキルを配っていないセットは、配っていないことを 2 つのページに書く", () => {
  assert.match(down, /「スキル作成」のセットの規約<\/h2>[\s\S]{0,300}スキル 6 本は、まだ配っていません。/);
  assert.match(list, /"label":"スキル作成"[\s\S]{0,3000}?"left":6/);
  assert.match(down, /「文章チェック」のセット<\/h2>/);
});

test("スキルの zip は、スクリプトのテストと、見本を作り直すスクリプトを持たない", () => {
  const dir = path.join(payload, "downloads");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".zip"))) {
    // zip の名前の欄は圧縮されないので、中身を展開せずに読める
    const text = fs.readFileSync(path.join(dir, f)).toString("latin1");
    assert.doesNotMatch(text, /agent-toolkit\/(skills\/[^/]+|shared\/[0-9a-f]+)\/scripts\/(tests\/|make-sample\.mjs)/, f);
  }
});
