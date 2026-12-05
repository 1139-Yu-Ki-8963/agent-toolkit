#!/usr/bin/env node
// read-rule-document.js のテスト。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "read-rule-document.js");
const { strengthOf, titleOf, bodyLines, quotesOf, uncovered, sourceOf } = require(S);
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-read-rule-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));

test("英語の強さの語は、大文字と小文字を区別しない", () => {
  assert.strictEqual(strengthOf("NEVER use black text.").weight, "直す");
  assert.strictEqual(strengthOf("never use black text.").weight, "直す");
  assert.strictEqual(strengthOf("You SHOULD keep it short.").weight, "できれば直す");
  assert.strictEqual(strengthOf("avoid new accent colors").weight, "できれば直す");
});

test("太字の Do と Don't を、記号を外して読む", () => {
  assert.strictEqual(strengthOf("- **Do** use the spacing scale.").weight, "直す");
  assert.strictEqual(strengthOf("- **Don't** use red text.").weight, "直す");
});

test("Do は行の頭の語のときだけ強さの語とし、document の do には当てない", () => {
  assert.strictEqual(strengthOf("- This document describes colors."), null);
  assert.strictEqual(strengthOf("- what to do next"), null);
});

test("1 行に直すとできれば直すの語があるときは、直すとする", () => {
  const s = strengthOf("- **Do** use one main button; avoid extra outlines.");
  assert.strictEqual(s.weight, "直す");
  assert.deepStrictEqual(s.words, ["Do", "avoid"]);
});

test("日本語の強さの語を読む", () => {
  assert.strictEqual(strengthOf("塗りボタンは、原則として 1 画面に 1 つとします。").weight, "できれば直す");
  assert.strictEqual(strengthOf("本文には必ず Sumi-900 を使う。").weight, "直す");
  assert.strictEqual(strengthOf("本文のテキストには、Sumi-900 を使用します。"), null);
});

test("front matter とコードの塊の行は読まない", () => {
  const lines = bodyLines("---\nname: never\n---\n```\nmust\n```\n- never x").map((l) => l.text);
  assert.deepStrictEqual(lines, ["- never x"]);
});

test("題名は、front matter の name、最初の # の見出し、の順に取る", () => {
  assert.strictEqual(titleOf('---\nname: "Example Shop UI"\n---\n## Overview\n', ".md"), "Example Shop UI");
  assert.strictEqual(titleOf("## Overview\n# 色の決まり\n", ".md"), "色の決まり");
  assert.strictEqual(titleOf("## Overview\n", ".md"), null);
  assert.strictEqual(titleOf("<html><title>ボタン</title><h1>x</h1>", ".html"), "ボタン");
});

test("下書きと入れなかった決まりの引用を読み、引用にない強さの行を出す", () => {
  const q = quotesOf("- 出典: S1 「**Do** use the spacing scale.」\n- 採らなかった決まり: S2 「別の決まり」(採らなかった理由: y)\n- 決まりの引用: 図「並び」(a.png)");
  assert.deepStrictEqual(q, ["Do use the spacing scale.", "別の決まり", "図「並び」(a.png)"]);
  const s = [{ text: "- **Do** use the spacing scale." }, { text: "- **Don't** use red text." }];
  assert.deepStrictEqual(uncovered(s, q).map((x) => x.text), ["- **Don't** use red text."]);
});

test("1 つのファイルなら題名と版を出し、引用にない行があれば終了コード 1", () => {
  const r = path.join(D, "rule.md");
  const d = path.join(D, "draft.md");
  fs.writeFileSync(r, "# ボタン\n- **Do** use one primary button.\n- **Don't** use three.\n");
  fs.writeFileSync(d, "- 出典: S1 「**Do** use one primary button.」\n");
  const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
  const a = run([r, "--fallback", "rule"]);
  assert.strictEqual(a.status, 0);
  const j = JSON.parse(a.stdout);
  assert.strictEqual(j.title, "ボタン");
  assert.match(j.version, /^[0-9a-f]{64}$/);
  assert.strictEqual(j.sentences.length, 2);
  assert.strictEqual(run([r, "--fallback", "rule", "--draft", d]).status, 1);
  assert.strictEqual(run([r]).status, 2);
});

test("出典は、プロジェクトの下ならプロジェクトからの相対パス、外で git の最上位の下なら最上位の名前からのパス、どちらでもなければ絶対パスとする", () => {
  const repo = path.join(D, "shop-repo");
  const project = path.join(repo, "app");
  fs.mkdirSync(path.join(repo, ".git"), { recursive: true });
  fs.mkdirSync(path.join(project, "docs"), { recursive: true });
  fs.mkdirSync(path.join(repo, "docs"), { recursive: true });
  fs.mkdirSync(path.join(D, "elsewhere"), { recursive: true });
  assert.strictEqual(sourceOf(project, path.join(project, "docs", "color.md")), "docs/color.md");
  assert.strictEqual(sourceOf(project, path.join(repo, "docs", "color.md")), "shop-repo/docs/color.md");
  assert.strictEqual(sourceOf(project, path.join(D, "elsewhere", "color.md")), path.join(D, "elsewhere", "color.md").split(path.sep).join("/"));
});

test("--project と --source を渡すと source を出し、片方だけなら終了コード 2", () => {
  const p = path.join(D, "proj");
  fs.mkdirSync(path.join(p, "docs"), { recursive: true });
  const r = path.join(p, "docs", "rule.md");
  fs.writeFileSync(r, "# 色\n");
  const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
  const a = run([r, "--fallback", "rule", "--project", p, "--source", r]);
  assert.strictEqual(a.status, 0);
  assert.strictEqual(JSON.parse(a.stdout).source, "docs/rule.md");
  assert.strictEqual(run([r, "--fallback", "rule", "--project", p]).status, 2);
});
