#!/usr/bin/env node
// 目的: apply-fixes.js が、直しの組の位置を直す前の中身で決め、同じ前の文、重なる前の文、同じキーを conflicts に出し、--write のときだけ全文を 1 回書くことと、引数と直しの組の json の誤りで終了コード 2 になり、標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行を出すことを確かめる
// 引数: なし
// 読むもの: 1 つ上の apply-fixes.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "../../共通/scripts/apply-fixes.js");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-apply-fixes-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
const SRC = [
  "const boxStyle: ExampleUi.StyleProps = {",
  "  padding: '8px',",
  "  border: '1px solid gray',",
  "  fontSize: 12,",
  "  cursor: on ? 'not-allowed' : 'pointer',",
  "}",
  "export function Card() {",
  "  return (",
  "    <div style={{ fontSize: 13, color: 'red' }}>",
  "      <span style={{ fontWeight: 700 }}>Don't stop</span>",
  "      <span style={{ fontWeight: 700 }}>b</span>",
  "    </div>",
  "  )",
  "}",
  "",
].join("\n");
let seq = 0;
const files = (edits, src = SRC, ext = ".tsx") => { seq++; const f = path.join(D, `画面-${seq}${ext}`), e = path.join(D, `直しの組-${seq}.json`); fs.writeFileSync(f, src); fs.writeFileSync(e, JSON.stringify(edits)); return [f, e]; };
const ed = (numbers, quote, after, occurrence = 1, before = quote) => ({ numbers, quote, occurrence, before, after });
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
let pass = 0, fail = 0;
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`成功: ${name}`); } else { fail++; console.log(`失敗: ${name}(${detail})`); } };
const check = (name, edits, code, want, opts = {}) => { const [f, e] = files(edits, opts.src, opts.ext); const r = run([f, e, ...(opts.write === false ? [] : ["--write"])]); let ok = r.status === code, o = null; try { o = JSON.parse(r.stdout); } catch { ok = ok && want === null; } if (ok && want) { try { ok = want(o, fs.readFileSync(f, "utf8")); } catch { ok = false; } } t(name, ok, `終了コード ${r.status}、出力 ${(r.stdout + r.stderr).trim()}`); };
const shrink = ed([12], "<div style={{ fontSize: 13, color: 'red' }}>", "<div style={{ fontSize: 12, color: 'red' }}>");
const grow = ed([8], "fontSize: 12,", "fontSize: 14,");
const expected = SRC.replace("fontSize: 12,", "fontSize: 14,").replace("fontSize: 13, color", "fontSize: 12, color");
check("前の直しで同じ文字の並びが増えても、すべての位置を元の中身で決めてから当てる", [shrink, grow], 0, (o, out) => out === expected && o.written === true);
check("直しの組の順を入れ替えても、同じ中身を書く", [grow, shrink], 0, (o, out) => out === expected);
const UP = "const head = { fontSize: 13, color: 'a' }\nconst body = { fontSize: 12, color: 'b' }\n";
const upWant = "const head = { fontSize: 12, color: 'a' }\nconst body = { fontSize: 14, color: 'b' }\n";
check("前の行の直しが同じ文字の並びを先に作っても、後の行の 1 つ目の出現を直す", [ed([12], "{ fontSize: 13, color: 'a' }", "{ fontSize: 12, color: 'a' }"), ed([8], "fontSize: 12,", "fontSize: 14,")], 0, (o, out) => out === upWant && o.edits[1].line === 2, { src: UP });
check("前の行の直しを後に並べても、同じ中身を書く", [ed([8], "fontSize: 12,", "fontSize: 14,"), ed([12], "{ fontSize: 13, color: 'a' }", "{ fontSize: 12, color: 'a' }")], 0, (o, out) => out === upWant, { src: UP });
check("同じ quote の 1 つ目と 2 つ目の出現を、両方とも元の位置で直す", [ed([5], "fontWeight: 700", "fontWeight: 400"), ed([9], "fontWeight: 700", "fontWeight: 400", 2)], 0, (o, out) => !out.includes("fontWeight: 700") && out.split("fontWeight: 400").length === 3);
check("同じ前の文に違う後の文を持つ 2 件は、「同じ前の文」で終了コード 1 とし、書かない", [ed([4], "fontSize: 12,", "fontSize: 14,"), ed([6], "fontSize: 12,", "fontSize: 16,")], 1, (o, out) => out === SRC && o.written === false && o.conflicts.length === 1 && o.conflicts[0].kind === "同じ前の文" && o.conflicts[0].numbers.join() === "4,6" && o.conflicts[0].line === 4);
check("一部が重なる前の文の 2 件は、「重なる前の文」で終了コード 1", [ed([1], "  border: '1px solid gray',\n  fontSize: 12,", "  border: 0,\n  fontSize: 14,"), ed([2], "fontSize: 12,\n  cursor", "fontSize: 16,\n  cursor")], 1, (o) => o.conflicts[0].kind === "重なる前の文" && o.conflicts[0].numbers.join() === "1,2");
check("同じオブジェクトに同じキーを追加する 2 件は、「同じキー」で終了コード 1 とし、2 件の番号を出す", [ed([17], "const boxStyle: ExampleUi.StyleProps = {", "const boxStyle: ExampleUi.StyleProps = {\n  color: 'a',"), ed([18], "border: '1px solid gray',", "border: '1px solid gray',\n  color: 'b',")], 1, (o, out) => out === SRC && o.conflicts.length === 1 && o.conflicts[0].kind === "同じキー" && o.conflicts[0].key === "color" && o.conflicts[0].numbers.join() === "17,18");
check("オブジェクトに既にあるキーを追加する 1 件も、「同じキー」とする", [ed([3], "border: '1px solid gray',", "border: '1px solid gray',\n  padding: '4px',")], 1, (o) => o.conflicts.length === 1 && o.conflicts[0].key === "padding" && o.conflicts[0].numbers.join() === "3");
check("JSX の style のオブジェクトの同じキーも見つける", [ed([7], "{ fontSize: 13, color: 'red' }", "{ fontSize: 13, color: 'red', fontSize: 14 }")], 1, (o) => o.conflicts.length === 1 && o.conflicts[0].key === "fontSize" && o.conflicts[0].line === 9);
check("直しに当たらない、元からある同じキーと、三項演算子の文字列は、キーとして数えない", [grow], 0, (o) => o.conflicts.length === 0, { src: SRC.replace("  padding: '8px',", "  padding: '8px',\n  padding: '9px',") });
check("CSS のファイルの同じプロパティは、「同じキー」にしない", [ed([1], "color: red;", "color: red;\n  color: var(--text);")], 0, (o, out) => o.conflicts.length === 0 && out.includes("var(--text)"), { src: ".box {\n  color: red;\n}\n", ext: ".css" });
check("前の文が quote の中の一部のときは、quote の出現の中の前の文を直す", [ed([1], "<span style={{ fontWeight: 700 }}>b</span>", "fontWeight: 400", 1, "fontWeight: 700")], 0, (o, out) => out.includes("{ fontWeight: 700 }}>Don't") && out.includes("{ fontWeight: 400 }}>b") && o.edits[0].line === 11);
check("前の文がなく後の文があるときは、「変更なし」とし、書かない", [ed([1], "fontSize: 99,", "fontSize: 12,")], 0, (o, out) => o.edits[0].status === "変更なし" && o.written === false && out === SRC);
check("前の文も後の文もないときは、「ない」で終了コード 1", [ed([1], "fontSize: 99,", "fontSize: 98,"), grow], 1, (o, out) => o.edits[0].status === "ない" && o.written === false && out === SRC);
check("2 つの番号を持つ 1 件の直しは、1 つの直しとして当てる", [ed([4, 6], "fontSize: 12,", "fontSize: 14,")], 0, (o, out) => out === SRC.replace("fontSize: 12,", "fontSize: 14,") && o.edits[0].numbers.join() === "4,6");
check("--write のないときは、ファイルを書かない", [grow], 0, (o, out) => out === SRC && o.written === false && o.edits[0].status === "書く", { write: false });
check("直しの組が配列の形と違うときは、終了コード 2", [{ numbers: [1], quote: "", occurrence: 1, before: "a", after: "b" }], 2, null);
const CSS = ".field {\n  color: #333;\n}\n.note {\n  color: #666;\n}\n";
const ins = (numbers, insert_after, after) => ({ numbers, kind: "insert", insert_after, after });
check("insert は、insert_after の行の後ろに CSS を追加する", [ins([12], ".field {", "  caret-color: blue;")], 0, (o, out) => out === ".field {\n  caret-color: blue;\n  color: #333;\n}\n.note {\n  color: #666;\n}\n" && o.edits[0].kind === "insert" && o.edits[0].line_after === 2, { src: CSS, ext: ".css" });
check("insert_after が空の insert は、ファイルの末尾に追加する", [ins([12], "", ".field::placeholder {\n  color: #aaa;\n}")], 0, (o, out) => out === CSS + ".field::placeholder {\n  color: #aaa;\n}\n" && o.edits[0].line_after === 7, { src: CSS, ext: ".css" });
check("末尾に改行のないファイルの末尾に追加するときは、改行を入れてから追加する", [ins([1], "", "b {}")], 0, (o, out) => out === "a {}\nb {}\n" && o.edits[0].line_after === 2, { src: "a {}", ext: ".css" });
check("insert_after の行が 2 つ以上あるときは、「ない」で終了コード 1", [ins([12], "}", "x {}")], 1, (o, out) => o.edits[0].status === "ない" && out === CSS, { src: CSS, ext: ".css" });
check("追加する CSS が既にあるときは、「変更なし」とする", [ins([12], "", ".note {\n  color: #666;\n}")], 0, (o, out) => o.edits[0].status === "変更なし" && out === CSS, { src: CSS, ext: ".css" });
const mixWant = ".field {\n  color: #222;\n}\n.x {}\n.note {\n  color: #555;\n}\n.y {}\n";
const mix = [ed([1], "color: #333;", "color: #222;"), ins([2], "}", ".x {}"), ed([3], "color: #666;", "color: #555;"), ins([4], "", ".y {}")];
check("同じファイルに insert と replace が混ざっても、元の中身で位置を決めて当てる", [mix[0], ed([3], "color: #666;", "color: #555;"), ins([2], ".field {", "  margin: 0;"), mix[3]], 0, (o, out) => out === ".field {\n  margin: 0;\n  color: #222;\n}\n.note {\n  color: #555;\n}\n.y {}\n" && o.edits.map((x) => x.line_after).join() === "3,6,2,8", { src: CSS, ext: ".css" });
check("insert と replace の順を入れ替えても、同じ中身を書く", [mix[3], ins([2], ".field {", "  margin: 0;"), ed([3], "color: #666;", "color: #555;"), mix[0]], 0, (o, out) => out === ".field {\n  margin: 0;\n  color: #222;\n}\n.note {\n  color: #555;\n}\n.y {}\n", { src: CSS, ext: ".css" });
check("同じ位置の 2 つの insert は、直しの組の順に並べて追加する", [ins([1], "", ".a {}"), ins([2], "", ".b {}")], 0, (o, out) => out === CSS + ".a {}\n.b {}\n", { src: CSS, ext: ".css" });
check("insert の CSS が replace の前の文の中に入るときは、「重なる前の文」", [ed([1], ".field {\n  color: #333;", ".field {\n  color: #222;"), ins([2], ".field {", "  margin: 0;")], 1, (o) => o.conflicts[0].kind === "重なる前の文", { src: CSS, ext: ".css" });
check("kind のない指摘と replace の指摘は、今までどおり前の文を後の文に置き換える", [{ ...ed([1], "color: #333;", "color: #222;"), kind: "replace" }, ed([2], "color: #666;", "color: #555;")], 0, (o, out) => out === CSS.replace("#333", "#222").replace("#666", "#555"), { src: CSS, ext: ".css" });
const IND = "function A() {\n  return (\n    <input\n      style={{ padding: 4 }}\n      type=\"text\"\n    />\n  )\n}\n";
check("字下げの違う前の文は、行頭の空白を除いてちょうど 1 回当たる箇所を直し、後の文の字下げをそろえる", [ed([1], "style={{ padding: 4 }}\n  type=\"text\"", "style={{ padding: 4 }}\n  type=\"text\"\n  placeholder=\"名前\"", 1, "style={{ padding: 4 }}\n  type=\"text\"")], 0, (o, out) => out === IND.replace("      type=\"text\"\n", "      type=\"text\"\n      placeholder=\"名前\"\n") && o.edits[0].line === 4 && o.edits[0].line_after === 4, { src: IND });
check("1 行目にも字下げを持つ前の文と後の文も、ファイルの字下げで当てる", [ed([1], "        style={{ padding: 4 }}", "        style={{ padding: 8 }}")], 0, (o, out) => out === IND.replace("padding: 4", "padding: 8"), { src: IND });
check("行頭の空白を除いても 2 回以上当たる前の文は、「ない」で終了コード 1", [ed([1], "  color: #333;\n}", "  color: #222;\n}", 1, "    }\n")], 1, (o, out) => o.edits[0].status === "ない" && out === CSS, { src: CSS, ext: ".css" });
check("直した後のファイルの行の番号を line_after に出す", [ed([1], "<span style={{ fontWeight: 700 }}>b</span>", "<span style={{ fontWeight: 400 }}>b</span>"), ed([2], "  padding: '8px',", "  padding: '8px',\n  margin: 0,")], 0, (o) => o.edits[0].line === 11 && o.edits[0].line_after === 12 && o.edits[1].line_after === 2);
check("insert_after を持たない insert と、知らない kind は、終了コード 2", [{ numbers: [1], kind: "insert", after: "a {}" }, { numbers: [2], kind: "move", quote: "a", occurrence: 1, before: "a", after: "b" }], 2, null);
// 改行の種類だけが違うファイルを作る
const crlf = (s) => s.replace(/\n/g, "\r\n");
const CR = crlf("<div>\n  <p>a</p>\n  <p>b</p>\n</div>\n");
const one = ed([1], "  <p>a</p>", "  <p>x</p>");
const many = ed([2], "  <p>a</p>\n  <p>b</p>", "  <p>c</p>\n  <p>d</p>");
check("CRLF のファイルの 1 行の直しは、CRLF のまま書く", [one], 0, (o, out) => out === CR.replace("<p>a", "<p>x") && o.written === true, { src: CR, ext: ".html" });
check("CRLF のファイルの複数行の直しは、LF の前の文で当て、CRLF のまま書く", [many], 0, (o, out) => out === crlf("<div>\n  <p>c</p>\n  <p>d</p>\n</div>\n") && o.edits[0].line === 2 && o.edits[0].line_after === 2, { src: CR, ext: ".html" });
check("CRLF のファイルで、直しの組の文が CRLF のときも当てる", [ed([2], crlf("  <p>a</p>\n  <p>b</p>"), crlf("  <p>c</p>\n  <p>d</p>"))], 0, (o, out) => out === crlf("<div>\n  <p>c</p>\n  <p>d</p>\n</div>\n"), { src: CR, ext: ".html" });
check("CRLF のファイルで、字下げだけが違う複数行の前の文も当てる", [ed([2], "<p>a</p>\n<p>b</p>", "<p>c</p>\n<p>d</p>")], 0, (o, out) => out === crlf("<div>\n  <p>c</p>\n  <p>d</p>\n</div>\n"), { src: CR, ext: ".html" });
check("CRLF のファイルに追加する CSS も CRLF にする", [ins([1], "a {", "  color: red;")], 0, (o, out) => out === crlf("a {\n  color: red;\n}\n"), { src: crlf("a {\n}\n"), ext: ".css" });
check("改行の混ざったファイルは、直していない行の改行を変えない", [ed([1], "c\nd", "C\nD")], 0, (o, out) => out === "a\nb\r\nC\r\nD\r\ne\n", { src: "a\nb\r\nc\r\nd\r\ne\n", ext: ".html" });
t("引数が 1 つは、終了コード 2", run([path.join(D, "画面-1.tsx")]).status === 2, "引数 1 つ");
t("読めないファイルは、終了コード 2", run([path.join(D, "none.tsx"), path.join(D, "none.json")]).status === 2, "読めない");
// 標準エラーが、理由と次にすることの行を持つことを確かめるため
for (const [name, args] of [["引数が 1 つ", [path.join(D, "画面-1.tsx")]], ["読めないファイル", [path.join(D, "none.tsx"), path.join(D, "none.json")]]]) { const r = run(args); t(`${name}のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す`, r.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(r.stderr), r.stderr.trim()); }
console.log(`合格 ${pass} 件、不合格 ${fail} 件`);
process.exit(fail ? 1 : 0);
