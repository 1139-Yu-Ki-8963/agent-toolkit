// セットの名前、公式のプラグインの案内、zip の部品が、2 つのページにそろって出るかと、部品から組み立てた zip が置けるかを確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { SETS, labelOf, pluginsOf, rulesOf } from "../set-parts.mjs";
import { createRequire } from "node:module";
import { FOLDERS } from "../download-sets.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const payload = path.join(root, "payload");
const json = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
const goals = json("catalog/データ/目的.json").goals, items = json("catalog/データ/物.json").items, folders = json("scripts/skill-catalog.json").folders;
const list = fs.readFileSync(path.join(payload, "スキルと規約の一覧.html"), "utf8"), down = fs.readFileSync(path.join(payload, "スキルのダウンロード.html"), "utf8");
const zips = json("payload/downloads/parts.json"), partsDir = path.join(payload, "downloads/parts");
const { command, entries, fetchZip, plan } = createRequire(import.meta.url)("../zip-assemble.js");
const KINDS = ["スキル", "一式", "規約"], bytesOf = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
// ページと同じ組み立てで、選んだ目的の zip を作り、Mac の置き方の 1 行で、仮のホームに置く。npm から部品を入れる最後の「&& node …」は、実行しない
async function install(names, kinds) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "zip-home-")), p = plan(names.map((n) => zips.sets[n]), kinds), was = globalThis.fetch;
  globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: async () => bytesOf(fs.readFileSync(path.join(payload, decodeURIComponent(url.split("?")[0])))) });
  try { const z = await fetchZip(p, "downloads/parts/", zips.parts); fs.mkdirSync(path.join(home, "Downloads")); fs.writeFileSync(path.join(home, "Downloads", p.name + ".zip"), Buffer.from(z.arrayBuffer ? await z.arrayBuffer() : z)); } finally { globalThis.fetch = was; }
  const [place, setup] = command(p.name, p.has, false).split(" && node ~/"), run = spawnSync("bash", ["-c", place], { env: { ...process.env, HOME: home }, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr); return { home, p, setup, zip: path.join(home, "Downloads", p.name + ".zip") };
}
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

test("部品の表の部品は、すべてファイルがあり、表にない部品のファイルはない", () => {
  assert.deepEqual(fs.readdirSync(partsDir).map((f) => path.basename(f, ".zip").normalize("NFC")).sort(), Object.keys(zips.parts).sort());
  for (const s of Object.values(zips.sets)) for (const [name] of s.parts) assert.ok(zips.parts[name], name);
  for (const html of [list, down]) for (const n of Object.keys(zips.parts)) assert.ok(html.includes(`"${n}":[${zips.parts[n].join(",").replace(/,(.*)$/, ',"$1"')}]`), n);
});

test("規約を挙げるすべての目的の規約が、~/.claude/rules に置かれる", async () => {
  for (const g of withRules) {
    const r = rulesOf(g, folders, payload); assert.ok(r, g.name); assert.equal(r.ja.length, g.rules.length, g.name);
    const { home } = await install([g.name], ["規約"]);
    for (const [rel, abs] of r.files) assert.ok(fs.readFileSync(path.join(home, ".claude/rules", rel)).equals(fs.readFileSync(abs)), rel);
    fs.rmSync(home, { recursive: true, force: true });
  }
  assert.equal(rulesOf(goal("テストケースを作る"), folders, payload), null);
});

test("2 つ以上の目的を選んだ zip は、すべてのスキルを持ち、同じファイルを 1 回だけ持つ", async () => {
  const names = Object.keys(zips.sets), { home, p, zip } = await install(names, KINDS), list = entries(fs.readFileSync(zip)).map((e) => e.name);
  assert.equal(new Set(list).size, list.length); assert.equal(new Set(p.parts.map((x) => x[0] + x[1])).size, p.parts.length);
  const skills = new Set(names.flatMap((n) => zips.sets[n].parts.filter((x) => x[0].startsWith("skill-") && x[2] === "スキル").map((x) => x[0].slice(6))));
  for (const s of skills) assert.ok(fs.existsSync(path.join(home, ".claude/skills/agent-toolkit/skills", s, "SKILL.md")), s);
  fs.rmSync(home, { recursive: true, force: true });
});

test("共通のフォルダのファイルは、部品 common だけが持つ", () => {
  const own = new Map(entries(fs.readFileSync(path.join(partsDir, "common.zip"))).map((e) => [e.name, e.crc]));
  for (const f of fs.readdirSync(partsDir).filter((x) => x.startsWith("skill-") && !FOLDERS.some((y) => y.name + ".zip" === x))) for (const e of entries(fs.readFileSync(path.join(partsDir, f)))) assert.notEqual(own.get(e.name), e.crc, f + " の " + e.name);
});

test("フォルダを丸ごと配るセットは、目的のスキルと規約のすべてと hook の実体を持ち、Mac の置き方の 1 行で置ける", async () => {
  for (const f of FOLDERS) {
    const g = goal(f.goal), { home, setup } = await install([f.goal], ["一式"]), at = path.join(home, f.name);
    assert.ok(fs.existsSync(path.join(home, setup.split(" ")[0])), setup);
    // 一式は自分のスキルを点検するので、見本を作るコマンドが動く
    const guide = spawnSync("node", [".claude/skills/checking-skill-with-template/scripts/check-guide.mjs", ".claude/skills/fixing-skill/SKILL.md"], { cwd: at, encoding: "utf8" });
    assert.doesNotMatch(guide.stdout + guide.stderr, /guide\.html を作り直せない/);
    for (const x of g.flow) assert.ok(fs.existsSync(path.join(at, ".claude/skills", x.s ?? x, "SKILL.md")), x.s ?? x);
    const rules = fs.readdirSync(path.join(at, ".claude/rules"), { recursive: true }).map((x) => path.basename(x));
    for (const r of g.rules) assert.ok(rules.includes(r + ".md"), r);
    // 実体のない hook は、ファイルを書くたびにエラーを出す。「test ! -f」で始まる hook は、実体があるときだけ動く
    const hooks = Object.values(JSON.parse(fs.readFileSync(path.join(at, ".claude/settings.json"), "utf8")).hooks).flat().flatMap((h) => h.hooks.map((c) => c.command));
    for (const c of hooks.filter((c) => !c.startsWith("test ! -f"))) for (const m of c.matchAll(/\$CLAUDE_PROJECT_DIR"?\/([^"\s]+)/g)) assert.ok(fs.existsSync(path.join(at, m[1])), m[1]);
    assert.ok(list.includes(`"folder":true`) && down.includes(`${f.name}.zip`));
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("自作のスキルを持つスキル作成の目的は、1 つのフォルダの一式だけになる", () => {
  assert.equal(goals.filter((g) => g.flow.some((x) => (x.s ?? x) === "testing-skill-with-template")).length, 1);
  assert.match(down, /「スキルファクトリー」のセット<\/h2>/);
  assert.match(down, /「文章チェック」のセット<\/h2>/);
});

test("スキルの zip は、スクリプトのテストと、見本を作り直すスクリプトを持たない", () => {
  for (const f of fs.readdirSync(partsDir).filter((x) => !FOLDERS.some((y) => y.name + ".zip" === x))) {
    // zip の名前の欄は圧縮されないので、中身を展開せずに読める
    const text = fs.readFileSync(path.join(partsDir, f)).toString("latin1");
    assert.doesNotMatch(text, /scripts\/(tests\/|make-sample\.mjs)/, f);
  }
});
