#!/usr/bin/env node
// 目的: scripts/textlint-hook.js が、md と HTML の禁止語を指摘し、対象の外のファイルを通すかを、偽の textlint で確かめる
// 引数: なし
// 読むもの: scripts/textlint-hook.js
// 書くもの: 一時フォルダの中の、偽の textlint と見本のファイル
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const hook = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "textlint-hook.js");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-hook-test-"));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
// 偽の textlint: 検査するファイルに「禁止」の語があれば、その行の番号つきで指摘して終了コード 1 を返す
const bin = path.join(dir, "fake-textlint.js");
fs.writeFileSync(bin, `const fs=require("fs");const f=process.argv[process.argv.length-1];const l=fs.readFileSync(f,"utf8").split("\\n");const i=l.findIndex(x=>x.includes("禁止"));if(i>=0){console.log(f+":"+(i+1)+" 禁止");process.exit(1)}`);
const config = path.join(dir, ".textlintrc.json");
fs.writeFileSync(config, "{}");

function runHook(file, textlintBin = bin) {
  return spawnSync(process.execPath, [hook, config, textlintBin], { input: JSON.stringify({ tool_input: { file_path: file } }), encoding: "utf8" });
}
function write(name, body) {
  const p = path.join(dir, name);
  fs.writeFileSync(p, body);
  return p;
}

test("md に禁止語があると終了コード 2 と指摘を返す", () => {
  const r = runHook(write("a.md", "ok\n禁止\n"));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /a\.md:2/);
});
test("md に禁止語がないと終了コード 0", () => {
  assert.equal(runHook(write("b.md", "ok\n")).status, 0);
});
test("html の見える文の禁止語を、html の行の番号で指摘する", () => {
  const r = runHook(write("c.html", "<html>\n<body>\n<p>禁止</p>\n</body></html>\n"));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /c\.html:3/);
});
test("html の属性 alt と title と aria-label と placeholder の値を検査する", () => {
  for (const attr of ["alt", "title", "aria-label", "placeholder"]) {
    const r = runHook(write("d.htm", `<img ${attr}="禁止">\n`));
    assert.equal(r.status, 2, attr);
  }
});
test("html の script と style の外の文だけを渡し、中の英語コードと css は渡さない", () => {
  const body = "<style>.禁止{color:red}</style>\n<script>const x = 1; // 禁止\n</script>\n<p>ok</p>\n";
  assert.equal(runHook(write("e.html", body)).status, 0);
});
test("html の script の中の日本語の文字列を検査する", () => {
  const r = runHook(write("f.html", '<script>\nconst m = "禁止の文";\n</script>\n'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /f\.html:2/);
});
test("md と html 以外のファイルは検査しない", () => {
  assert.equal(runHook(write("g.txt", "禁止\n")).status, 0);
});
test("textlint がないと、入れてよいかを聞いて続ける案内を出して終了コード 2", () => {
  const r = runHook(write("h.md", "ok\n"), path.join(dir, "none.js"));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /入れてよいかをユーザーに 1 回だけ聞く。入れるなら、AI が入れて.*続ける。やめるか、入れても動かないなら、この会話ではもう聞かずに/);
});
test("標準入力が JSON でないと終了コード 0", () => {
  const r = spawnSync(process.execPath, [hook, config, bin], { input: "x", encoding: "utf8" });
  assert.equal(r.status, 0);
});

test("textlint が検査に失敗したときは、直し方の文を添えて 2 で終わる", () => {
  const broken = path.join(dir, "broken-textlint.js");
  fs.writeFileSync(broken, "console.error('boom');process.exit(2)");
  const r = runHook(write("h.md", "ok\n"), broken);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /textlint が検査できない/);
});

test("規則のパッケージがないときは、聞いて入れて続ける案内を出し、パッケージがあるときは出さない", () => {
  // textlint は、規則のパッケージがないときも、設定の誤りのときも、同じ文を出して 1 で終わる
  const nm = path.join(dir, "tools", "node_modules");
  const none = path.join(nm, "textlint", "bin", "textlint.js");
  fs.mkdirSync(path.dirname(none), { recursive: true });
  fs.writeFileSync(none, 'console.log("== No rules found, textlint hasn’t done anything ==");process.exit(1)');
  const lost = runHook(write("i.md", "ok\n"), none);
  assert.equal(lost.status, 2);
  assert.match(lost.stderr, /textlint-rule-preset-ai-words-ja がない。AI は、入れてよいかをユーザーに 1 回だけ聞く/);
  fs.mkdirSync(path.join(nm, "textlint-rule-preset-ai-words-ja"));
  const wrong = runHook(write("i.md", "ok\n"), none);
  assert.equal(wrong.status, 2);
  assert.doesNotMatch(wrong.stderr, /1 回だけ聞く/);
});
