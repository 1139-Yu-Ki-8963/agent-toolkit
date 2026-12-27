#!/usr/bin/env node
// 目的: sync-payload.mjs が、配る規約集 agent-rule から、作者の PC だけで使う公開の手順を除いて写すことと、目印の行がないときに止まることを確かめる
// 引数: なし
// 読むもの: scripts/sync-payload.mjs、scripts/payload-artifacts.json、payload/skill-factory/.claude/rules/agent/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DST = "payload/skill-factory/.claude/rules/agent";
const steps = ["AI は、agent-home の公開するスキルを直したときは、公開まで進める。", "直した公開するスキルの公開は、承認を求めずに行う。"];
const lines2 = ["規約集のファイルは、`tools/catalog/rules.mjs` が、DB から作る。", "採用した理由と採用しなかった理由は、DB の表 `rule_reason` が持つ。"];
const keep = ["公開(直した公開するスキルの公開を除く)の前に、承認を得る。", "次の行。"];

function setup(t, lines, own = lines2) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "sync-omit-")), repo = path.join(tmp, "repo"), src = path.join(tmp, "src");
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  for (const d of [path.join(repo, "scripts"), path.join(repo, ".private"), src]) fs.mkdirSync(d, { recursive: true });
  for (const f of ["sync-payload.mjs", "payload-artifacts.json"]) fs.copyFileSync(path.join(root, "scripts", f), path.join(repo, "scripts", f));
  fs.writeFileSync(path.join(src, "agent-rule.md"), [...own, ...lines].map((l) => `- ${l}\n`).join(""));
  const data = { chapters: [{ rules: [{ blocks: lines.map((text) => ({ text })), hooks: [{ what: "公開するスキルの公開が済んでいなければ止める。" }, { what: "<残す>" }] }] }] };
  fs.writeFileSync(path.join(src, "guide.html"), `<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`);
  fs.writeFileSync(path.join(repo, ".private/sync-manifest.json"), JSON.stringify({ mappings: [{ mode: "mirror", src, dst: DST }] }));
  return { read: (f) => fs.readFileSync(path.join(repo, DST, f), "utf8"), run: (flag) => spawnSync(process.execPath, [path.join(repo, "scripts/sync-payload.mjs"), flag], { encoding: "utf8" }) };
}

test("公開の手順を除いて写し、写したあとの確かめで差を出さない", (t) => {
  const { read, run } = setup(t, [keep[0], ...steps, keep[1]]);
  const r = run("--apply");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read("agent-rule.md"), "- 公開の前に、承認を得る。\n- 次の行。\n");
  const rule = JSON.parse(/id="data">([\s\S]*?)<\/script>/.exec(read("guide.html"))[1]).chapters[0].rules[0];
  assert.deepEqual(rule.blocks.map((b) => b.text), ["公開の前に、承認を得る。", "次の行。"]);
  assert.deepEqual(rule.hooks.map((h) => h.what), ["<残す>"]);
  assert.equal(run("--check").status, 0);
});

test("目印の行がないときは、写さずに止まる", (t) => {
  const { run } = setup(t, keep);
  const r = run("--apply");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /除く行の目印がない/);
});

test("データベースの説明の行の目印がないときも、写さずに止まる", (t) => {
  const { run } = setup(t, [keep[0], ...steps, keep[1]], lines2.slice(1));
  const r = run("--apply");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /除く行の目印がない/);
});

test("配っている規約集 agent-rule は、作者の PC だけの公開の手順と、データベースの説明を持たない", () => {
  for (const f of ["agent-rule.md", "guide.html"]) assert.doesNotMatch(fs.readFileSync(path.join(root, DST, f), "utf8"), /publish\.mjs|github-public|sync-payload|~\/agent-home|rules\.mjs|rule_reason|catalog\.sql/, f);
});
