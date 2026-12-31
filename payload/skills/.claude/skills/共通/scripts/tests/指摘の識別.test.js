#!/usr/bin/env node
// 目的: sarif-findings.js の、指摘の識別、つながり、引用の合否(決まり/指摘の識別.sql、共通の つながり.sql と 引用.sql)が、合う件で外れなし、外れる件で欄の場所つきの行を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の sarif-findings.js と 決まり/指摘の識別.sql、sarif-fixture.js、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const test = require("node:test");
const { AJV_SKIP } = require("./ajv-skip.mjs");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const V = require("../../../共通/scripts/sarif-findings.js");
const { identitiesOf } = V;
const { toSarif, makeProject, legacyItem } = require("./sarif-fixture.js");

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "shiteki-")));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const project = makeProject(tmp);
const w = (name, v) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(v)); return p; };

test("linkLines は、つながりの一覧の番号が先のファイルにあれば外れなし、なければ欄の場所つきの行を返す(指摘の一覧の規則の番号が DESIGN.md にあること)", { skip: AJV_SKIP }, () => {
  const s = toSarif([legacyItem(1, "直す")], { project });
  const ok = V.linkLines("指摘の一覧", s, { "DESIGN.md": path.join(project, "DESIGN.md") }, tmp);
  assert.deepEqual(ok, []);
  s.runs[0].results[0].ruleId = "Layout-77";
  const ng = V.linkLines("指摘の一覧", s, { "DESIGN.md": path.join(project, "DESIGN.md") }, tmp);
  assert.ok(ng.length > 0);
  // 外れの行が、規則の場所と、ない番号を持つことを見る
  assert.match(ng[0], /^\/runs\/0\/results\/0\/ruleId: 値 Layout-77 が DESIGN\.md に語としてない/);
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
  // 外れの行が、引用の場所と、画面のファイルの行を持つことを見る
  assert.match(l[0], /^\/runs\/0\/results\/0\/locations\/0\/physicalLocation\/region\/snippet\/text: src\/a\.css の 3 行から 3 行に引用がない。直し方: /);
  assert.deepEqual(V.sarifQuotes(toSarif([legacyItem(1, "直す", { line: 2, line_end: 3, quote: "display: block;\n  color: red;" })], { project }), project), [], "複数行の範囲");
  assert.deepEqual(V.sarifQuotes(toSarif([legacyItem(1, "直す", { line: 3, quote: "color:   red;" })], { project }), project), [], "空白の並びは 1 つにそろえて比べる");
  assert.equal(V.sarifQuotes(toSarif([legacyItem(1, "直す", { line: 99 })], { project }), project).length, 1, "行がファイルの行数を超える");
  assert.equal(V.sarifQuotes(toSarif([legacyItem(1, "直す", { file: "src/ない.css" })], { project }), project).length, 1, "ファイルがない");
  assert.deepEqual(V.sarifQuotes(toSarif([legacyItem(1, "直す", { quote: "ない;", url: "http://localhost/", width: [375], file_guessed: true }), legacyItem(2, "直す", { quote: "ない;", status: "なくなった" })], { project }), project), []);
});

test("identityLinks と fixedLinks は、一覧の同じ 1 件を指す件で 0、食い違う件で 1、一覧を読めないときに 2 を返し、番号だけの前の形の件を確かめから除く", () => {
  const listPath = w("識別の一覧.json", toSarif([legacyItem(1, "直す", { quote: "a" }), legacyItem(2, "直す", { quote: "b" })]));
  const ids = identitiesOf(JSON.parse(fs.readFileSync(listPath, "utf8")));
  const link = (x) => V.identityLinks({ fixed_numbers: x }, listPath);
  assert.deepEqual(link(ids), { code: 0, lines: [] });
  assert.deepEqual(link([{ ...ids[0], number: 2 }]), { code: 1, lines: ["/fixed_numbers/0: 番号 2 の指紋と規則が、一覧の指摘 2 と合わない(同じ指紋と規則の指摘: 1)。直し方: 番号を選び直す"] });
  assert.ok(link([{ ...ids[0], number: 9 }]).lines[0].startsWith("/fixed_numbers/0/number: "));
  assert.ok(link([{ ...ids[0], ruleId: "Motion-01" }]).lines.some((l) => l.startsWith("/fixed_numbers/0/ruleId: ")));
  const rec = (target, x) => ({ target, fixed_numbers: x, files: [] });
  assert.equal(V.fixedLinks(rec(listPath, [7, ids[0]])).code, 0);
  assert.equal(V.fixedLinks(rec(path.join(tmp, "ない一覧.json"), [7])).code, 0);
  assert.equal(V.fixedLinks(rec(path.join(tmp, "ない一覧.json"), [ids[0]])).code, 2);
});

test("quoteLines は、直さないと決めた箇所の一覧のうち、番号で渡した件(複数行の引用と絶対パスのファイル)の引用を確かめる", () => {
  const abs = path.join(project, "src", "a.css");
  const rec = (o) => ({ 指摘の番号: 1, 規則: "Colors-01", 理由: "理由", 指紋: "fileQuote/v1:" + "0".repeat(32), 決めた日: "2026-12-17", ...o });
  const list = { 記録: [rec({ ファイル: "src/a.css", 行: 3, 引用: "color: red;" }), rec({ ファイル: "src/a.css", 行: 2, 引用: "display: block;\n  color: red;" }), rec({ ファイル: abs, 行: 6, 引用: "outline: none;" })], 場所の決まらない記録: [] };
  assert.deepEqual(V.quoteLines(list, project, { 種類: "skip", 番号: [1, 2] }), []);
  list.記録[1].行 = 5;
  list.記録[2].引用 = "ない";
  const l = V.quoteLines(list, project, { 種類: "skip", 番号: [1, 2] });
  assert.equal(l.length, 2);
  // 複数行の引用の行の範囲が出ることを見る
  assert.match(l[0], /^\/記録\/1\/引用: src\/a\.css の 5 行から 6 行に引用がない/);
  // 絶対パスの件の場所が出ることを見る
  assert.match(l[1], /^\/記録\/2\/引用: /);
});
