// セットの名前、公式のプラグインの案内、規約のダウンロードが、2 つのページにそろって出るかを確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { SETS, labelOf, pluginsOf, rulesOf } from "../set-parts.mjs";
import { FOLDERS, folderMac } from "../download-sets.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const payload = path.join(root, "payload");
const json = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
const goals = json("catalog/データ/目的.json").goals, items = json("catalog/データ/物.json").items, folders = json("scripts/skill-catalog.json").folders;
const list = fs.readFileSync(path.join(payload, "スキルと規約の一覧.html"), "utf8"), down = fs.readFileSync(path.join(payload, "スキルのダウンロード.html"), "utf8");
const goal = (n) => goals.find((g) => g.name === n);
// フォルダを丸ごと配るセットの規約は、そのフォルダの中にある
const withRules = goals.filter((g) => g.rules?.length && !FOLDERS.some((f) => f.goal === g.name));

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
  for (const g of withRules) {
    const r = rulesOf(g, folders, payload);
    assert.ok(r, g.name); assert.equal(r.ja.length, g.rules.length, g.name);
    assert.ok(fs.existsSync(path.join(payload, r.href)), r.href);
    assert.ok(list.includes(r.href) && down.includes(r.href), `${r.href} がページにない`);
  }
  assert.equal(rulesOf(goal("テストケースを作る"), folders, payload), null);
});

test("Mac の置き方の 1 行が、保存した規約を ~/.claude/rules に置く", () => {
  for (const g of withRules) {
    const r = rulesOf(g, folders, payload), home = fs.mkdtempSync(path.join(os.tmpdir(), "rules-home-"));
    fs.mkdirSync(path.join(home, "Downloads")); fs.copyFileSync(path.join(payload, r.href), path.join(home, "Downloads", r.file));
    const run = spawnSync("bash", ["-c", r.mac], { env: { ...process.env, HOME: home }, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    for (const [rel, abs] of r.files ?? [[r.file, path.join(payload, r.href)]]) assert.ok(fs.readFileSync(path.join(home, ".claude/rules", rel)).equals(fs.readFileSync(abs)), rel);
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("フォルダを丸ごと配るセットは、目的のスキルと規約のすべてと hook の実体を持ち、Mac の置き方の 1 行で置ける", () => {
  for (const f of FOLDERS) {
    const g = goal(f.goal), home = fs.mkdtempSync(path.join(os.tmpdir(), "folder-home-")), at = path.join(home, f.name);
    fs.mkdirSync(path.join(home, "Downloads")); fs.copyFileSync(path.join(payload, "downloads", f.name + ".zip"), path.join(home, "Downloads", f.name + ".zip"));
    // 最後の「&& node …」は npm から部品を入れるので、テストでは実行せず、実体があることだけを確かめる
    const [place, setup] = folderMac(f.name).split(" && node ~/" + f.name + "/");
    const run = spawnSync("bash", ["-c", place], { env: { ...process.env, HOME: home }, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.ok(fs.existsSync(path.join(at, setup)), setup);
    // 一式は自分のスキルを点検するので、見本を作るコマンドが動く
    const guide = spawnSync("node", [".claude/skills/checking-skill-with-template/scripts/check-guide.mjs", ".claude/skills/fixing-skill/SKILL.md"], { cwd: at, encoding: "utf8" });
    assert.doesNotMatch(guide.stdout + guide.stderr, /guide\.html を作り直せない/);
    for (const x of g.flow) assert.ok(fs.existsSync(path.join(at, ".claude/skills", x.s ?? x, "SKILL.md")), x.s ?? x);
    const rules = fs.readdirSync(path.join(at, ".claude/rules"), { recursive: true }).map((x) => path.basename(x));
    for (const r of g.rules) assert.ok(rules.includes(r + ".md"), r);
    // 実体のない hook は、ファイルを書くたびにエラーを出す。「test ! -f」で始まる hook は、実体があるときだけ動く
    const hooks = Object.values(JSON.parse(fs.readFileSync(path.join(at, ".claude/settings.json"), "utf8")).hooks).flat().flatMap((h) => h.hooks.map((c) => c.command));
    for (const c of hooks.filter((c) => !c.startsWith("test ! -f"))) for (const m of c.matchAll(/\$CLAUDE_PROJECT_DIR"?\/([^"\s]+)/g)) assert.ok(fs.existsSync(path.join(at, m[1])), m[1]);
    assert.ok(list.includes(`"folder":true`) && down.includes(`downloads/${f.name}.zip`));
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("自作のスキルを持つスキル作成の目的は、1 つのフォルダの一式だけになる", () => {
  assert.equal(goals.filter((g) => g.flow.some((x) => (x.s ?? x) === "testing-skill-with-template")).length, 1);
  assert.match(down, /「スキルファクトリー」のセット<\/h2>/);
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
