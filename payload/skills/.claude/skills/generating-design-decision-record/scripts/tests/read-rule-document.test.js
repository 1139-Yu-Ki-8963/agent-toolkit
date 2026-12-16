#!/usr/bin/env node
// 目的: read-rule-document.js が、題名、版、本文、強さの語を持つ行と重さ、出典、引用にない行を出すことと、--url のページをファイルに保存せずに読むことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-rule-document.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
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

test("表の見出しの行と区切りの行は拾わず、表の中身の行は拾う", () => {
  const f = path.join(D, "table.md");
  fs.writeFileSync(f, "# 部品\n\n| 用途 | 推奨クラス |\n| --- | --- |\n| 登録 | btn-main を推奨 |\n\n用途 | 必ず使うクラス\n:---|---:\n取消 | btn-sub\n");
  const r = spawnSync(process.execPath, [S, f, "--fallback", "x"], { encoding: "utf8" });
  assert.strictEqual(r.status, 0);
  assert.deepStrictEqual(JSON.parse(r.stdout).sentences.map((s) => s.line), [5]);
});

test("本文の 1 文ずつを、番号を持つ候補にし、見出しと表の見出しの行は外す", () => {
  const f = path.join(D, "cand.md");
  fs.writeFileSync(f, "# 権限\n\n権限がないときは非表示にする。サーバーのエラーは画面の上に出す。\n\n| 用途 | 推奨クラス |\n|---|---|\n| 登録 | btn |\n\n---\n");
  const h = path.join(D, "cand.html");
  fs.writeFileSync(h, "<head><title>t</title></head>\n<h2>見出し</h2>\n<p>画面仕様に明記する。</p>\n");
  const run = (x) => JSON.parse(spawnSync(process.execPath, [S, x, "--fallback", "x"], { encoding: "utf8" }).stdout).candidates;
  assert.deepStrictEqual(run(f).map((c) => [c.番号, c.line, c.text]), [[1, 3, "権限がないときは非表示にする。"], [2, 3, "サーバーのエラーは画面の上に出す。"], [3, 7, "| 登録 | btn |"]]);
  assert.deepStrictEqual(run(h).map((c) => c.text), ["画面仕様に明記する。"]);
});

test("途中で改行した文はつないでから分け、空行、箇条書き、文の終わりの印、HTML の段落ではつながない", () => {
  const { read } = require(S);
  const f = path.join(D, "wrap.md");
  fs.writeFileSync(f, "# 色\n\n本文の色は、必ず\n黒にする。見出しの色は\n青にする。\n\n- 余白は\n  8px にする\n- 角は丸める\n\nUse blue.\nNever use red\nfor text\n");
  const c = read([f], "x").candidates;
  assert.deepStrictEqual(c.map((x) => [x.line, x.text]), [[3, "本文の色は、必ず黒にする。"], [4, "見出しの色は青にする。"], [7, "- 余白は8px にする"], [9, "- 角は丸める"], [11, "Use blue."], [12, "Never use red for text"]]);
  const h = path.join(D, "wrap.html");
  fs.writeFileSync(h, "<p>色は\n黒にする</p>\n<p>角は丸める</p>\n");
  assert.deepStrictEqual(read([h], "x").candidates.map((x) => x.text), ["色は黒にする", "角は丸める"]);
});

test("引用の中の箇条書きと見出し、日本語の箇条書きの記号、タグの段落、行の頭の Do、閉じていない < の行はつながない", () => {
  const { read } = require(S);
  const f = path.join(D, "nojoin.md");
  const lines = ["> ## 色", "> - 黒にする", "> - 丸める", "", "・色は黒", "※影は禁止", "① 余白は 8px", "", "<p>色は黒</p>", "<p>角は丸</p>", "", "Buttons", "Do use tokens", "", "幅が x<sm のとき", "y>lg は 3 列", "", "**色は黒にする。**", "角は丸める"];
  fs.writeFileSync(f, lines.join("\n"));
  assert.deepStrictEqual(read([f], "x").candidates.map((x) => x.line), [1, 2, 3, 5, 6, 7, 9, 10, 12, 13, 15, 16, 18, 19]);
  assert.strictEqual(read([f], "x").candidates.find((x) => x.line === 13).weight, "直す");
});

test("強さの語を持つ文は候補と同じ単位で数え、強さの語を持つ見出しは見出し行の印を持つ候補にして強さの語の行にしない", () => {
  const { read } = require(S);
  const f = path.join(D, "strong.md");
  fs.writeFileSync(f, "## 禁止事項\n\n黒にする。必ず次の色を\n使う。\n");
  const r = read([f], "x");
  assert.deepStrictEqual(r.sentences.map((s) => s.text), ["必ず次の色を使う。"]);
  assert.deepStrictEqual(r.candidates.map((x) => [x.weight, Boolean(x.見出し行)]), [["", true], ["", false], ["直す", false]]);
  assert.deepStrictEqual(r.candidates.map((x) => x.text), ["禁止事項", "黒にする。", "必ず次の色を使う。"]);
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

test("--url は、ページをファイルに保存せずに読み、本文と本文の sha256 の版を出す", async () => {
  const crypto = require("crypto");
  const { readUrl } = require(S);
  const page = "<html><head><title>色の決まり</title></head><body><p>本文の色は、必ず黒にする。</p></body></html>";
  const saved = globalThis.fetch;
  // ネットワークを使わずに確かめるため、fetch を、決まったページを返す関数に差し替える。
  globalThis.fetch = async (url) => (url === "https://example.com/rule/" ? { ok: true, status: 200, text: async () => page } : { ok: false, status: 404, text: async () => "" });
  try {
    const before = fs.readdirSync(D).length;
    const j = await readUrl("https://example.com/rule/", "rule");
    assert.strictEqual(j.title, "色の決まり");
    assert.strictEqual(j.version, crypto.createHash("sha256").update(page).digest("hex"));
    assert.strictEqual(j.texts[0].text, page);
    assert.strictEqual(j.sentences.length, 1);
    assert.strictEqual(fs.readdirSync(D).length, before);
    await assert.rejects(readUrl("https://example.com/none/", "rule"));
  } finally {
    globalThis.fetch = saved;
  }
});

test("ファイルと --url の両方か、どちらもないときは終了コード 2", () => {
  const f = path.join(D, "both.md");
  fs.writeFileSync(f, "# a\n");
  assert.strictEqual(spawnSync(process.execPath, [S, f, "--url", "http://127.0.0.1:9/", "--fallback", "x"]).status, 2);
  assert.strictEqual(spawnSync(process.execPath, [S, "--fallback", "x"]).status, 2);
});

test("フォルダを渡すと、その下の全階層の読む形式のファイルを、パスの名前の順に読み、読む形式でないファイルは中止する", () => {
  const dir = path.join(D, "folder");
  fs.mkdirSync(path.join(dir, "b"), { recursive: true });
  fs.writeFileSync(path.join(dir, "b", "z.md"), "# 色\n\n必ず黒にする。\n");
  fs.writeFileSync(path.join(dir, "a.txt"), "余白は 8px にする。\n");
  fs.writeFileSync(path.join(dir, "logo.png"), "x");
  const r = spawnSync("node", [S, dir, "--fallback", "規約"], { encoding: "utf8" });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(r.stdout).texts.map((t) => path.basename(t.file)), ["a.txt", "z.md"]);
  const bad = spawnSync("node", [S, path.join(dir, "logo.png"), "--fallback", "規約"], { encoding: "utf8" });
  assert.strictEqual(bad.status, 2);
  assert.match(bad.stderr, /^理由: .*読む形式.*ファイルでない/);
  assert.match(bad.stderr, /ユーザーが次にすること: .*展開/);
  fs.mkdirSync(path.join(D, "empty"));
  assert.strictEqual(spawnSync("node", [S, path.join(D, "empty"), "--fallback", "規約"], { encoding: "utf8" }).status, 2);
});
