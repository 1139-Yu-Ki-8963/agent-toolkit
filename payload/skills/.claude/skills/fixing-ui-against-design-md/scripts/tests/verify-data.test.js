#!/usr/bin/env node
// 目的: verify-data.js が、共通の check-shape.mjs と check-links.mjs をこのスキルの形のファイルとつながりの一覧で実行して終了コードと外れの行を返し、基準フォルダ(DESIGN.md と 指摘の一覧.json をつなぎ、プロジェクトの直下をつなぐ)を作って消し、共通のスクリプトが確かめられない SARIF の場所の引用と、複数行の引用と絶対パスのファイルの引用を確かめることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の verify-data.js と、sarif-fixture.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
const test = require("node:test");
const { AJV_SKIP } = require("./ajv-skip.mjs");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const V = require("../verify-data.js");
const { toSarif, makeProject, legacyItem } = require("./sarif-fixture.js");

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "verify-data-")));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const project = makeProject(tmp);
const w = (name, v) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(v)); return p; };

test("shape は、合う JSON で 0、外れで 1 と欄の場所つきの行を返す", { skip: AJV_SKIP }, () => {
  assert.equal(V.shape("直した行.schema.json", w("ok.json", { target: "/a/指摘の一覧.json", fixed_numbers: [1], files: [] })).code, 0);
  const r = V.shape("直した行.schema.json", w("ng.json", { target: "a", fixed_numbers: [0, 0], files: [{ path: "/x", file: "x", lines: [] }], 余分: 1 }));
  assert.equal(r.code, 1);
  assert.ok(r.lines.some((l) => l.startsWith("/余分: ")), r.lines.join("\n"));
  assert.ok(r.lines.some((l) => l.startsWith("/target: ")));
  assert.ok(r.lines.some((l) => l.startsWith("/files/0/lines: ")));
});

test("shape は、ない形のファイルの名前と、ない JSON で 2 を返す", () => {
  assert.equal(V.shape("ない形.json", w("a.json", {})).code, 2);
  assert.equal(V.shape("直した行.schema.json", path.join(tmp, "none.json")).code, 2);
});

test("withBase は、DESIGN.md と 指摘の一覧.json をつなぎ、プロジェクトの直下をつなぎ(同じ名前の DESIGN.md は、つなぎ直す)、終わったら基準フォルダを消す", () => {
  const list = w("一覧.json", { 内容: 1 });
  let seen;
  V.withBase({ project, design: path.join(project, "DESIGN.md"), list }, (base) => {
    seen = base;
    assert.ok(fs.existsSync(path.join(base, "src", "a.css")));
    assert.equal(fs.readFileSync(path.join(base, "指摘の一覧.json"), "utf8"), '{"内容":1}');
    assert.ok(fs.readFileSync(path.join(base, "DESIGN.md"), "utf8").includes("Colors-01"));
  });
  assert.equal(fs.existsSync(seen), false);
  assert.throws(() => V.withBase({ project }, () => { throw new Error("x"); }), /x/);
});

test("links は、つながりの一覧の番号が先のファイルにあれば 0、なければ 1 と欄の場所つきの行を返す(指摘の一覧の規則の番号が DESIGN.md にあること)", { skip: AJV_SKIP }, () => {
  const s = toSarif([legacyItem(1, "直す")], { project });
  const ok = V.withBase({ design: path.join(project, "DESIGN.md") }, (base) => V.links("指摘の一覧.つながり.json", w("s.json", s), base));
  assert.equal(ok.code, 0, ok.lines.join("\n"));
  s.runs[0].results[0].ruleId = "Layout-77";
  const ng = V.withBase({ design: path.join(project, "DESIGN.md") }, (base) => V.links("指摘の一覧.つながり.json", w("s2.json", s), base));
  assert.equal(ng.code, 1);
  assert.match(ng.lines[0], /^\/runs\/0\/results\/0\/ruleId: 値 Layout-77 が DESIGN\.md に語としてない/);
});

test("designPath は、相対パスをプロジェクトからのパスにし、絶対パスをそのまま返し、値がなければ null を返す", () => {
  assert.equal(V.designPath(toSarif([], { project }), project), path.join(project, "DESIGN.md"));
  assert.equal(V.designPath(toSarif([], { project, design: "/x/DESIGN.md" }), project), "/x/DESIGN.md");
  assert.equal(V.designPath({}, project), null);
});

test("sarifQuotes は、場所の引用が行の範囲にあれば外れなし。なければ、場所の欄を指す行を返す。複数行の引用と、推し量ったファイルと、なくなった指摘を扱う", () => {
  assert.deepEqual(V.sarifQuotes(toSarif([legacyItem(1, "直す")], { project }), project), []);
  const bad = toSarif([legacyItem(1, "直す", { quote: "color: blue;" })], { project });
  const l = V.sarifQuotes(bad, project);
  assert.equal(l.length, 1);
  assert.match(l[0], /^\/runs\/0\/results\/0\/locations\/0\/physicalLocation\/region\/snippet\/text: src\/a\.css の 3 行から 3 行に引用がない。直し方: /);
  assert.deepEqual(V.sarifQuotes(toSarif([legacyItem(1, "直す", { line: 2, line_end: 3, quote: "display: block;\n  color: red;" })], { project }), project), [], "複数行の範囲");
  assert.deepEqual(V.sarifQuotes(toSarif([legacyItem(1, "直す", { line: 3, quote: "color:   red;" })], { project }), project), [], "空白の並びは 1 つにそろえて比べる");
  assert.equal(V.sarifQuotes(toSarif([legacyItem(1, "直す", { line: 99 })], { project }), project).length, 1, "行がファイルの行数を超える");
  assert.equal(V.sarifQuotes(toSarif([legacyItem(1, "直す", { file: "src/ない.css" })], { project }), project).length, 1, "ファイルがない");
  assert.deepEqual(V.sarifQuotes(toSarif([legacyItem(1, "直す", { quote: "ない;", url: "http://localhost/", width: [375], file_guessed: true }), legacyItem(2, "直す", { quote: "ない;", status: "なくなった" })], { project }), project), []);
});

test("skipQuotes は、複数行の引用の件と絶対パスのファイルの件だけを確かめ、splitSkipForLinks は、その件を除いた一覧を返す", () => {
  const abs = path.join(project, "src", "a.css");
  const rec = (o) => ({ 指摘の番号: 1, 規則: "Colors-01", 理由: "理由", 指紋: "fileQuote/v1:" + "0".repeat(32), 決めた日: "2026-12-17", ...o });
  const list = { 記録: [rec({ ファイル: "src/a.css", 行: 3, 引用: "color: red;" }), rec({ ファイル: "src/a.css", 行: 2, 引用: "display: block;\n  color: red;" }), rec({ ファイル: abs, 行: 6, 引用: "outline: none;" })], 場所の決まらない記録: [] };
  assert.deepEqual(V.skipQuotes(list, project), []);
  assert.equal(V.splitSkipForLinks(list).記録.length, 1);
  list.記録[1].行 = 5;
  list.記録[2].引用 = "ない";
  const l = V.skipQuotes(list, project);
  assert.equal(l.length, 2);
  assert.match(l[0], /^\/記録\/1\/引用: src\/a\.css の 5 行から 6 行に引用がない/);
  assert.match(l[1], /^\/記録\/2\/引用: /);
});
