#!/usr/bin/env node
// 目的: merge-findings.js のレビュアーの指摘のまとめ方、single(1 人だけが指摘なら true)、重さ、通し番号、件数と、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の merge-findings.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { AJV_SKIP } = require("../../../共通/scripts/tests/ajv-skip.mjs");
if (AJV_SKIP) { console.log(`飛ばした: ${AJV_SKIP}`); process.exit(0); }
const S = path.join(__dirname, "..", "merge-findings.js");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-merge-findings-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (name, body) => { const p = path.join(D, name); fs.writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body)); return p; };
// 挙げた行のない束の返り値(判定が空)のファイルを書く
const rv = (name, findings) => w(name, { 判定: [], 指摘: findings });
const designLines = [
  "---", "version: alpha", "name: t", "colors:", "  primary: \"#0017C1\"", "  text: \"#1A1A1C\"", "rounded:", "  sm: 4px", "---", "",
  "# t のデザインの決まり", "", "## Overview", "", "t の画面は、落ち着いた見た目とする。", "", "## Colors", "",
  "### Colors-01: 本文の文字の色は `colors.text` とする", "- 出典: S1 「x」", "- 重さ: 直す", "- 確かめる場所: コード", "- 合格の例: a", "- 違反の例: b", "",
  "### Colors-02: 塗りのボタンは 1 画面に 1 つとする", "- 出典: S1 「y」", "- 重さ: できれば直す", "- 確かめる場所: 画面", "- 合格の例: a", "- 違反の例: b", "",
  "## Elevation & Depth", "",
  "### Elevation-01: カードの影は 1 段とする", "- 出典: S1 「v」", "- 重さ: 直す", "- 確かめる場所: コード", "- 合格の例: a", "- 違反の例: b", "",
  "## Accessibility", "",
  "### Accessibility-01: 押す場所は 44px 以上とする", "- 出典: S1 「z」", "- 確かめる場所: 画面", "- 合格の例: a", "- 違反の例: b", "",
  "### Accessibility-02: (消した規則)", "",
  "## Sources", "", "- S1: t の決まり(場所: rules.md、version: 0000)",
];
const lineOf = (id) => designLines.findIndex((l) => l.startsWith(`### ${id}:`)) + 1;
const design = w("DESIGN.md", designLines.join("\r\n"));
const base = { rule_file: design, file: "index.html", occurrence: 1, rule_line: 99, rule_quote: "q", problem: "p", fix_before: "b", fix_after: "a", fix_reason: "r", decision_needed: false, checked_by: ["code"], kind: "replace" };
const color = { ...base, rule_id: "Colors-01", rule_viewpoint: "Colors-01", line: 12, quote: "color: #999;" };
const prim = { ...base, rule_id: "Colors-02", rule_viewpoint: "Colors-02", line: 20, quote: "<button class=p>" };
const shadow = { ...base, rule_id: "Elevation-01", rule_viewpoint: "Elevation-01", line: 30, quote: "box-shadow: 0 8px 24px;" };
const size = { ...base, rule_id: "Accessibility-01", rule_viewpoint: "x", line: 51, quote: "height: 32px;", url: "file:///a.html", width: [1440], selector: ".s", photo: ["写真/1-1440.png"], file_guessed: true };
const photo = { ...size, selector: "", width: 375, photo: "写真/1-375.png", photo_area: "上から 2 つ目の  カードのボタン" };
const a = rv("1-1.json", [prim, color, size, shadow, photo, { ...photo, photo_area: "右上の閉じるボタン" }]);
const b = rv("1-2.json", [{ ...color, line: 13 }, { ...size, file: "other.css", line: 2 }, { ...photo, width: [375], photo_area: " 上から 2 つ目の カードのボタン" }]);
const out = path.join(D, "まとめた指摘.json");
const r = run(["--design", design, "--out", out, a, b]);
t("終了コード 0", r.status === 0);
const m = r.status === 0 ? JSON.parse(fs.readFileSync(out, "utf8")) : [];
const counts = r.status === 0 ? JSON.parse(r.stdout) : {};
const byArea = (s) => m.filter((x) => x.photo_area && x.photo_area.includes(s));
t("同じ鍵の指摘を 1 件にまとめる(行の番号と推し量ったファイルは鍵に入れない)", m.length === 6);
t("2 人が出した指摘は single が false", m.find((x) => x.rule_id === "Colors-01").single === false && m.find((x) => x.rule_id === "Accessibility-01" && x.selector === ".s").single === false);
t("1 人だけが出した指摘は single が true", m.find((x) => x.rule_id === "Colors-02").single === true && m.find((x) => x.rule_id === "Elevation-01").single === true);
t("写真の指摘で selector が空のときは、空白の並びをそろえた photo_area を鍵に入れる", byArea("カードのボタン").length === 1 && byArea("カードのボタン")[0].single === false && byArea("閉じるボタン").length === 1 && byArea("閉じるボタン")[0].single === true);
t("重さを DESIGN.md の行「重さ: 」から付け、行がないときは直す", m.find((x) => x.rule_id === "Colors-02").weight === "できれば直す" && m.find((x) => x.rule_id === "Accessibility-01").weight === "直す");
t("rule_line と rule_viewpoint を DESIGN.md の規則の見出しから付ける", m.find((x) => x.rule_id === "Colors-01").rule_line === lineOf("Colors-01") && m.find((x) => x.rule_id === "Colors-01").rule_viewpoint === "Colors-01: 本文の文字の色は `colors.text` とする" && m.find((x) => x.rule_id === "Accessibility-01").rule_line === lineOf("Accessibility-01") && m.find((x) => x.rule_id === "Elevation-01").rule_line === lineOf("Elevation-01"));
t("重さの重い順、DESIGN.md の節の順(Elevation & Depth は Colors と Accessibility の間)に並べ、1 から通し番号を付ける", m.map((x) => x.number).join() === "1,2,3,4,5,6" && m[0].rule_id === "Colors-01" && m[1].rule_id === "Elevation-01" && m[2].rule_id === "Accessibility-01" && m[5].weight === "できれば直す");
t("重さごとの件数を数える", counts.by_weight["直す"] === 5 && counts.by_weight["できれば直す"] === 1 && counts.total === 6);
t("DESIGN.md の節ごとの件数を、節の見出しの最初の語(## Elevation & Depth は Elevation)で数える", counts.by_section["Colors"] === 2 && counts.by_section["Elevation"] === 1 && counts.by_section["Accessibility"] === 3 && !("Elevation & Depth" in counts.by_section));
const unknown = run(["--design", design, "--out", path.join(D, "u.json"), rv("u1.json", [color, { ...color, rule_id: "Colors-09" }, { ...color, rule_id: "Accessibility-02" }])]);
const um = unknown.status === 0 ? JSON.parse(fs.readFileSync(path.join(D, "u.json"), "utf8")) : [];
t("今の DESIGN.md にない規則の番号と、消した規則の番号の指摘を外し、外した件数を出す", um.length === 1 && um[0].rule_id === "Colors-01" && JSON.parse(unknown.stdout).excluded === 2 && JSON.parse(unknown.stdout).total === 1);
const dup = run(["--design", design, "--out", path.join(D, "d.json"), a, a]);
const dm = dup.status === 0 ? JSON.parse(fs.readFileSync(path.join(D, "d.json"), "utf8")) : [];
t("同じパスを 2 回渡しても 1 回として読み、1 人だけの指摘を 2 人の指摘にしない", dm.find((x) => x.rule_id === "Colors-02").single === true);
const e = run(["--design", design, "--out", path.join(D, "e.json"), rv("e1.json", []), rv("e2.json", [])]);
t("2 人とも 0 件なら空の配列と 0 件の件数を出す", e.status === 0 && fs.readFileSync(path.join(D, "e.json"), "utf8").trim() === "[]" && JSON.parse(e.stdout).total === 0);
t("引数が足りないと終了コード 2", run(["--design", design, a]).status === 2);
t("指摘だけの配列は終了コード 2 で、理由と、レビュアーを起動し直す次の手を出し、まとめた指摘を書かない", [[color], []].every((body, i) => { const o = path.join(D, `arr-${i}.json`); const r2 = run(["--design", design, "--out", o, w(`arr${i}-1.json`, body)]); return r2.status === 2 && !fs.existsSync(o) && /^理由: .*指摘だけの配列で.*\nユーザーが次にすること: そのファイルを書いたレビュアーを起動し直し、step 6-4 /.test(r2.stderr); }));
t("判定と指摘を持たない返り値は終了コード 2", run(["--design", design, "--out", path.join(D, "x.json"), w("obj.json", {})]).status === 2);
t("DESIGN.md がないと終了コード 2", run(["--design", path.join(D, "none.md"), "--out", path.join(D, "y.json"), a]).status === 2);
const sa = rv("s1.json", [{ ...color, quote: "color:  red;\n  margin: 0;" }]);
const sb = rv("s2.json", [{ ...color, quote: " color: red;\tmargin: 0; " }]);
const so = path.join(D, "s.json");
const sr = run(["--design", design, "--out", so, sa, sb]);
const sm = sr.status === 0 ? JSON.parse(fs.readFileSync(so, "utf8")) : [];
t("quote の空白の並び(半角の空白、タブ、改行)だけが違う 2 件は 1 件にまとめ、quote は 1 人目の文字列のまま残す", sm.length === 1 && sm[0].single === false && sm[0].quote === "color:  red;\n  margin: 0;");
const src = path.join(D, "src");
fs.mkdirSync(src, { recursive: true });
fs.writeFileSync(path.join(src, "Card.tsx"), ["const box = {", "  padding: '10px 12px',", "  border: '1px solid var(--line)',", "}", "const button = {", "  background: 'var(--old-bg)',", "  color: 'var(--old-text)',", "}", "const note = {", "  color: '#123456',", "}"].join("\n"));
const vars = w("vars.json", { root: D, vars: Object.fromEntries(["--line", "--gold", "--ink", "--text-warn", "--text-sub"].map((n) => [n, [{ file: "src/a.css", line: 1, value: "#111111" }]])), insert_target: "src/a.css" });
const cfile = path.join(src, "Card.tsx");
const k = { ...base, rule_file: design, file: cfile, rule_id: "Colors-01", rule_viewpoint: "Colors-01", occurrence: 1 };
const g1 = rv("2-1.json", [
  { ...k, line: 6, quote: "  background: 'var(--old-bg)',", fix_before: "  background: 'var(--old-bg)',\n  color: 'var(--old-text)',", fix_after: "  background: 'var(--gold)',\n  color: 'var(--ink)'," },
  { ...k, line: 2, quote: "  padding: '10px 12px',", fix_before: "  padding: '10px 12px',\n  border: '1px solid var(--line)',", fix_after: "  padding: '10px 12px',\n  background: 'transparent',\n  border: '1px solid var(--line)'," },
  { ...k, line: 10, quote: "  color: '#123456',", fix_before: "  color: '#123456',", decision_needed: true, fix_after: ["  color: 'var(--neutral)',", "  color: 'var(--warning)',"] },
  { ...k, rule_id: "Colors-02", line: 10, quote: "  color: '#123456',", fix_before: "  color: '#123456',", decision_needed: true, fix_after: ["  color: 'var(--neutral)',", "  color: 'var(--warning)',"] },
]);
const g2 = rv("2-2.json", [
  { ...k, line: 6, quote: "  background: 'var(--old-bg)',", fix_before: "  background: 'var(--old-bg)',", fix_after: "  background: 'var(--gold)'," },
  { ...k, line: 7, quote: "  color: 'var(--old-text)',", fix_before: "  color: 'var(--old-text)',", fix_after: "  color: 'var(--ink)'," },
  { ...k, line: 1, quote: "const box = {", fix_before: "const box = {\n  padding: '10px 12px',", fix_after: "const box = {\n  padding: '10px 12px',\n  background: 'transparent'," },
  { ...k, line: 10, quote: "  color: '#123456',", fix_before: "  color: '#123456',", decision_needed: true, fix_after: ["  color: 'var(--text-warn)',", "  color: 'var(--text-sub)',"] },
  { ...k, rule_id: "Colors-02", line: 10, quote: "  color: '#123456',", fix_before: "  color: '#123456',", decision_needed: true, fix_after: ["  color: 'var(--text-warn)',", "  color: 'var(--text-sub)',"] },
  { ...k, rule_id: "Elevation-01", line: 9, quote: "const note = {", fix_before: "const note = {", fix_after: "const note = { color: var(--nothing)," },
]);
const g3 = rv("1-1.json", [{ ...k, line: 6, quote: "  background: 'var(--old-bg)',", fix_before: "  background: 'var(--old-bg)',", fix_after: "  background: 'var(--gold)'," }]);
const go = path.join(D, "g.json");
const gd = path.join(D, "gd.json");
const gr = run(["--design", design, "--root", D, "--css-vars", vars, "--out", go, "--dropped", gd, g1, g2, g3]);
t("新しい引数で終了コード 0", gr.status === 0);
const gm = gr.status === 0 ? JSON.parse(fs.readFileSync(go, "utf8")) : [];
const at = (line) => gm.filter((x) => x.line <= line && line <= x.line_end);
t("file をプロジェクトのフォルダからの相対パスにそろえる", gm.length > 0 && gm.every((x) => x.file === "src/Card.tsx"));
t("同じ規則で fix_before の行の範囲が重なる指摘(6 行と 6〜7 行と 7 行)を 1 件にまとめ、2 人の指摘にする", at(6).length === 1 && at(6)[0].line_end === 7 && at(6)[0].single === false && at(7).length === 1);
t("代表は、行の範囲が最も広い指摘の fix_before と案を持つ", at(6)[0].fix_before.includes("color: 'var(--old-text)'") && at(6)[0].fix_after.includes("var(--ink)"));
t("引用の行が違っても(1 行と 2 行)、fix_before の範囲が重なれば 1 件にまとめる", gm.filter((x) => x.line <= 2 && 1 <= x.line_end).length === 1);
const c10 = at(10);
t("定義のない変数の案を外してから案を合わせ、2 人目の案と decision_needed を残す", c10.length === 1 && c10[0].decision_needed === true && JSON.stringify(c10[0].fix_after) === JSON.stringify(["  color: 'var(--text-warn)',", "  color: 'var(--text-sub)',"]));
t("同じ行の同じ直しを持つ違う規則(Colors-01 と Colors-02)を 1 件にまとめ、related_rules に入れる", c10[0].rule_id === "Colors-01" && c10[0].related_rules.length === 1 && c10[0].related_rules[0].rule_id === "Colors-02" && c10[0].related_rules[0].weight === "できれば直す");
t("まとめた指摘は、前の回との突き合わせの欄(match_keys)を持たない(突き合わせは指紋で行う)", !("match_keys" in c10[0]));
const gc = gr.status === 0 ? JSON.parse(gr.stdout) : {};
const dropped = fs.existsSync(gd) ? JSON.parse(fs.readFileSync(gd, "utf8")) : [];
t("案がすべて定義のない変数の指摘を外し、外した指摘.json と dropped に出す", dropped.length === 1 && dropped[0].rule_id === "Elevation-01" && dropped[0].undefined_vars.includes("--nothing") && gc.dropped === 1 && !gm.some((x) => x.rule_id === "Elevation-01"));
t("案が 1 つに減った指摘は decision_needed を false にし、fix_after を文字列にする", (() => { const o = path.join(D, "one.json"); run(["--design", design, "--css-vars", vars, "--out", o, rv("3-1.json", [{ ...k, file: "x.css", line: 3, quote: "c", decision_needed: true, fix_after: ["color: var(--gold);", "color: var(--neutral);"] }])]); const x = JSON.parse(fs.readFileSync(o, "utf8"))[0]; return x.decision_needed === false && x.fix_after === "color: var(--gold);"; })());
t("束 1 と束 2 の同じレビュアーの指摘を、2 人の指摘にしない", (() => { const o = path.join(D, "who.json"); run(["--design", design, "--out", o, rv("1-2.json", [{ ...k, file: "x.css", line: 3, quote: "c" }]), rv("2-2b-2.json", [{ ...k, file: "x.css", line: 3, quote: "c" }])]); return JSON.parse(fs.readFileSync(o, "utf8"))[0].single === true; })());
t("まとめたあとの指摘に、同じファイルの重なる行の同じ直しが 2 件ない", (() => { const { duplicates } = require(path.join(__dirname, "..", "merge-findings.js")); return duplicates(gm).length === 0; })());
fs.writeFileSync(path.join(src, "Form.tsx"), ["const inputStyle = {", "  padding: '10px 12px',", "  border: '1px solid var(--line)',", "  borderRadius: 8,", "}", "export default function Form() {", "  return (", "    <div>", "      <p style={{ fontWeight: 700 }}>a</p>", "      <p style={{ fontWeight: 700 }}>b</p>", "      <h1 style={{ fontWeight: 800, fontSize: 18 }}>t</h1>", "    </div>", "  )", "}"].join("\n"));
const ff = path.join(src, "Form.tsx");
const h1 = rv("5-1.json", [
  { ...k, file: ff, rule_id: "Colors-01", line: 1, quote: "const inputStyle = {", fix_before: "const inputStyle = {", fix_after: "const inputStyle = {\n  background: 'transparent',", fix_reason: "背景を透明にする。" },
  { ...k, file: ff, rule_id: "Colors-01", line: 9, quote: "      <p style={{ fontWeight: 700 }}>a</p>", fix_before: "<p style={{ fontWeight: 700 }}>a</p>", fix_after: "<p style={{ fontWeight: 400 }}>a</p>" },
  { ...k, file: ff, rule_id: "Colors-01", line: 11, quote: "<h1 style={{ fontWeight: 800, fontSize: 18 }}>t</h1>", fix_before: "<h1 style={{ fontWeight: 800, fontSize: 18 }}>t</h1>", fix_after: "<h1 style={{ fontWeight: 800, fontSize: 20 }}>t</h1>" },
  { ...size, file: ff, rule_id: "Accessibility-01", line: 0, quote: "", fix_before: "", selector: "#name", width: [1440, 375], photo: ["写真/1-1440.png"], fix_after: "input::placeholder { color: var(--line); }", checked_by: ["measure"], fix_reason: "比を上げる。" },
]);
const h2 = rv("5-2.json", [
  { ...k, file: ff, rule_id: "Colors-01", line: 3, quote: "  border: '1px solid var(--line)',", fix_before: "  border: '1px solid var(--line)',", fix_after: "  border: '1px solid var(--line)',\n  background: 'transparent',", fix_reason: "背景を追加する。" },
  { ...k, file: ff, rule_id: "Colors-01", line: 10, quote: "      <p style={{ fontWeight: 700 }}>b</p>", fix_before: "<p style={{ fontWeight: 700 }}>b</p>", fix_after: "<p style={{ fontWeight: 400 }}>b</p>" },
  { ...k, file: ff, rule_id: "Colors-02", line: 11, quote: "<h1 style={{ fontWeight: 800, fontSize: 18 }}>t</h1>", fix_before: "<h1 style={{ fontWeight: 800, fontSize: 18 }}>t</h1>", fix_after: "<h1 style={{ fontWeight: 400, fontSize: 14 }}>t</h1>" },
  { ...k, file: ff, rule_id: "Elevation-01", line: 11, quote: "<h1 style={{ fontWeight: 800, fontSize: 18 }}>t</h1>", fix_before: "fontSize: 18", fix_after: "fontSize: 18, boxShadow: 'none'" },
  { ...size, file: ff, rule_id: "Accessibility-01", line: 0, quote: "", fix_before: "", selector: "#pass", width: 375, photo: "写真/1-375.png", fix_after: "#pass::placeholder { color: var(--line); }", checked_by: ["measure", "photo"], fix_reason: "比を上げる。" },
  { ...size, file: ff, rule_id: "Accessibility-01", line: 0, quote: "", fix_before: "", selector: "#name, #pass", width: [375], photo: "写真/1-375.png", fix_after: "#name::placeholder, #pass::placeholder { color: var(--gold); }", checked_by: ["photo"], fix_reason: "比を上げる。" },
]);
const ho = path.join(D, "h.json");
const hr = run(["--design", design, "--root", D, "--css-vars", vars, "--out", ho, h1, h2]);
const hm = hr.status === 0 ? JSON.parse(fs.readFileSync(ho, "utf8")) : [];
t("同じ規則で、行の範囲は重ならないが同じオブジェクトの中の指摘(1 行と 3 行)を 1 件にまとめる", hr.status === 0 && hm.filter((x) => x.rule_id === "Colors-01" && x.line <= 3 && x.line_end >= 1).length === 1);
t("1 行で開いて閉じる style の別々の要素(9 行と 10 行)はまとめない", hm.filter((x) => x.rule_id === "Colors-01" && (x.line === 9 || x.line === 10)).length === 2);
const scr = hm.filter((x) => x.url);
t("画面の指摘で、セレクタが違うだけで同じ要素を指す 3 件を 1 件にまとめ、セレクタと幅と写真を合わせる", scr.length === 1 && scr[0].selector === "#name, #pass" && JSON.stringify(scr[0].width) === "[375,1440]" && scr[0].single === false);
t("値の組(color: var(--line))が同じ案を 1 つにし、違う案は残す", scr.length === 1 && Array.isArray(scr[0].fix_after) && scr[0].fix_after.length === 2);
t("案を合わせたときは、理由の文が案の数を持つ", scr.length === 1 && scr[0].fix_reason.startsWith("直し方の案は 2 つとする"));
t("checked_by を、まとめた指摘のすべての材料にする", scr.length === 1 && ["measure", "photo"].every((x) => scr[0].checked_by.includes(x)));
const l11 = hm.filter((x) => x.line === 11);
const c11 = l11.find((x) => x.rule_id === "Colors-01");
const d11 = l11.find((x) => x.rule_id === "Colors-02");
t("同じ箇所の違う規則で fix_before が同じでも、共通する案がない 2 件はまとめない", !!c11 && !!d11 && !c11.related_rules && !d11.related_rules && c11.fix_after !== d11.fix_after);
const e11 = l11.find((x) => x.rule_id === "Elevation-01");
t("同じ行の違う規則の違う直しは、互いの番号を same_place_numbers に持つ", l11.length === 3 && !!e11 && c11.same_place_numbers.includes(e11.number) && c11.same_place_numbers.includes(d11.number) && e11.same_place_numbers.includes(c11.number));
// アイコンだけの操作の 1 行に、名前がない違反と tabindex="-1" の違反が 2 つある。名前を追加するだけの案は、tabindex の違反を残す。
const iconLine = `<a><span class="icon-back" tabindex="-1" onclick="back()"></span></a>`;
const named = iconLine.replace("<span ", '<span title="戻る" aria-label="戻る" ');
const reachable = iconLine.replace(' tabindex="-1"', "");
const both = named.replace(' tabindex="-1"', "");
const icon = (rule_id, fix_after) => ({ ...k, file: "icon.html", rule_id, rule_viewpoint: rule_id, line: 1, quote: iconLine, fix_before: iconLine, fix_after });
const mergeIcon = (name, x, y) => { const o = path.join(D, `${name}.json`); run(["--design", design, "--out", o, rv(`${name}-1.json`, x), rv(`${name}-2.json`, y)]); return JSON.parse(fs.readFileSync(o, "utf8")); };
const split = mergeIcon("icon-split", [icon("Colors-01", named), icon("Colors-02", reachable)], [icon("Colors-01", named), icon("Colors-02", reachable)]);
t("片方の違反だけを消す案の 2 つの規則は、2 件に分ける", split.length === 2 && split.map((x) => x.rule_id).join() === "Colors-01,Colors-02" && split.every((x) => !x.related_rules && x.decision_needed === false) && split[0].same_place_numbers.includes(split[1].number));
// 失敗のときと成功のときに消す同じ 1 行が、1 つの関数の 2 か所にある。
w("src/save.js", "function save() {\n  post().fail(function () {\n    hideLoading(document.body);\n  });\n  done();\n  hideLoading(document.body);\n}\n");
const hide = (line, occurrence, extra = {}) => ({ ...k, file: "src/save.js", rule_id: "Colors-01", line, occurrence, quote: "hideLoading(document.body);", fix_before: "hideLoading(document.body);", fix_after: "hideLoading('#main_form');", ...extra });
const mergeHide = (name, x, y) => { const o = path.join(D, `${name}.json`); run(["--design", design, "--root", D, "--out", o, rv(`${name}-1.json`, x), rv(`${name}-2.json`, y)]); return JSON.parse(fs.readFileSync(o, "utf8")); };
const two = mergeHide("hide", [hide(3, 1), hide(6, 2)], [hide(3, 1), hide(6, 2)]);
t("同じ文を別の行で直す 2 件は、まとめない", two.length === 2 && two.map((x) => `${x.line}:${x.occurrence}`).join() === "3:1,6:2");
const wrong = mergeHide("hide-wrong", [hide(3, 1)], [hide(6, 1)]);
t("出現の番号の書き違いは、ファイルから数え直して、2 件にする", wrong.length === 2 && wrong[1].occurrence === 2);
const wide = mergeHide("hide-wide", [hide(3, 1, { quote: "hideLoading(document.body);\n  });\n  done();\n" })], [hide(6, 2)]);
t("広い引用の指摘があっても、別の行の指摘とまとめない", wide.length === 2);
const body = "function save() {\n  showLoading(document.body);\n  post().fail(function () {\n    hideLoading(document.body);\n  });\n  done();\n  hideLoading(document.body);\n}";
w("src/load.js", `${body}\n`);
const load = (line, occurrence, before, after, quote = before) => ({ ...k, file: "src/load.js", rule_id: "Colors-01", line, occurrence, quote, fix_before: before, fix_after: after });
const hidden = [load(4, 1, "hideLoading(document.body);", "hideLoading('#main_form');"), load(7, 2, "hideLoading(document.body);", "hideLoading('#main_form');")];
const shown = mergeHide("show", [load(1, 1, "showLoading(document.body);", "showLoading('#main_form');", body)], hidden);
t("広い引用の、違う文を直す指摘に、2 か所の指摘が吸収されない", shown.length === 3 && shown.filter((x) => x.fix_before === "hideLoading(document.body);").length === 2);
const whole = mergeHide("whole", [load(1, 1, body, body.replace("showLoading(document.body)", "showLoading('#main_form')"))], hidden);
t("関数全体を直す指摘が書き換えない文の指摘は、まとめない", whole.length === 3);
const styled = (s) => s.replace("<span ", '<span style="width: 16px;" ');
const sameDecl = mergeIcon("icon-style", [icon("Colors-01", styled(named)), icon("Colors-02", styled(reachable))], [icon("Colors-01", styled(named))]);
t("宣言が同じで属性が違う案の 2 つの規則は、2 件に分ける", sameDecl.length === 2 && sameDecl.every((x) => !x.related_rules));
const joined = mergeIcon("icon-both", [icon("Colors-01", [named, both]), icon("Colors-02", both)], [icon("Colors-01", named)]);
t("違う規則をまとめた related_rules の 1 件ずつが、その規則のレビュアーの問題の文(problem)を持つ", joined.length === 1 && typeof joined[0].related_rules[0].problem === "string" && joined[0].related_rules[0].problem !== "");
t("両方の違反を消す共通の案があるときは、1 件にまとめ、共通の案だけを残す", joined.length === 1 && joined[0].fix_after === both && joined[0].decision_needed === false && joined[0].related_rules[0].rule_id === "Colors-02");
const { reindent } = require(path.join(__dirname, "..", "merge-findings.js"));
t("案の各行の字下げを、fix_before の 1 行目の字下げにそろえる", reindent("      border: 0,\n        color: red,", "    border: 1px,") === "    border: 0,\n      color: red,");
const io = path.join(D, "indent.json");
run(["--design", design, "--out", io, rv("6-1.json", [{ ...k, file: "x.css", line: 3, quote: "  a: 1,", fix_before: "  a: 1,", decision_needed: true, fix_after: ["a: 2,", "            a: 2,"] }]), rv("6-2.json", [{ ...k, file: "x.css", line: 3, quote: "  a: 1,", fix_before: "  a: 1,", fix_after: "      a: 2," }])]);
const ix = JSON.parse(fs.readFileSync(io, "utf8"));
t("字下げの違いだけの案を 1 つにし、fix_before の字下げで書く", ix.length === 1 && ix[0].decision_needed === false && ix[0].fix_after === "  a: 2,");
fs.writeFileSync(path.join(D, "src", "app.css"), [":root {", "  --line: #cccccc;", "}", ".card { color: red; }"].join("\n"));
const ins = (o) => ({ ...size, file: "src/app.css", file_guessed: false, rule_id: "Accessibility-01", line: 0, quote: "", fix_before: "", kind: "insert", insert_after: "}", fix_after: "#name::placeholder { color: var(--line); }", checked_by: ["measure"], selector: "#name", ...o });
const ino = path.join(D, "ins.json");
const inr = run(["--design", design, "--root", D, "--css-vars", vars, "--out", ino, rv("7-1.json", [ins({})]), rv("7-2.json", [ins({ fix_after: "  #name::placeholder {\n    color: var(--line);\n  }" })])]);
const inx = inr.status === 0 ? JSON.parse(fs.readFileSync(ino, "utf8")) : [];
t("kind が insert の画面の指摘をまとめ、kind、file、insert_after を残す", inx.length === 1 && inx[0].kind === "insert" && inx[0].file === "src/app.css" && inx[0].insert_after === "}" && inx[0].single === false);
// 部品の規則の対象の要素の外の指摘を、対象の外の指摘に分ける。
{
  const cd = w("DESIGN-c.md", [...designLines.slice(0, designLines.indexOf("## Colors")), "## Components", "",
    "### Components-01: th の部品 G1 のうち、クラス `cell` をすべて持つ要素は、`th.cell`(基本) のどれかの作りにする", "- 出典: S1 「x」", "- 重さ: 直す", "- 確かめる場所: コード", "- 合格の例: a", "- 違反の例: b", "", "## Sources", "", "- S1: t"].join("\n"));
  const th = (line) => ({ ...base, rule_file: cd, rule_id: "Components-01", rule_viewpoint: "Components-01", line, quote: "<th>", file: "t.html" });
  const scope = w("scope.json", { rules: [{ rule_id: "Components-01", kind: "classes", tag: "th", description: "th で、クラス cell をすべて持つ要素", classes: ["cell"] }], targets: [{ rule_id: "Components-01", file: path.join(D, "t.html"), line: 5, line_end: 6, tag: "th", classes: ["cell"] }] });
  const co = path.join(D, "c.json");
  const cs = path.join(D, "cs.json");
  const cr = run(["--design", cd, "--root", D, "--scope", scope, "--out", co, "--out-of-scope", cs, rv("8-1.json", [th(2), th(5)])]);
  const cm = cr.status === 0 ? JSON.parse(fs.readFileSync(co, "utf8")) : [];
  const skipped = cr.status === 0 ? JSON.parse(fs.readFileSync(cs, "utf8")) : [];
  t("対象の要素の行の範囲と重なる指摘だけを残し、クラスのない th の指摘(範囲の外)を対象の外の指摘に分ける", cm.length === 1 && cm[0].line === 5 && skipped.length === 1 && skipped[0].line === 2 && JSON.parse(cr.stdout).out_of_scope === 1);
  const cn = run(["--design", cd, "--root", D, "--out", path.join(D, "c2.json"), rv("8-2.json", [th(2)])]);
  t("--scope がないときは、部品の規則の指摘を絞らず、件数に out_of_scope を出さない", cn.status === 0 && JSON.parse(cn.stdout).total === 1 && !("out_of_scope" in JSON.parse(cn.stdout)));
}
{
  // 判定を持つ返り値: 1 人だけが「当たる」とし、もう 1 人が同じ挙げた行を「当たらない」とした指摘は、「照合する人で分かれた」として両方の理由を持つ。
  const hit = (rule_id, file, line, verdict, reason, finding) => ({ rule_id, file, line, verdict, reason, ...(finding ? { finding } : {}) });
  const f1 = { ...color, line: 12, after_look: "本文の文字の色が colors.text になる", other_changes: [[{ file: "style.css", before: ".t { color: #999; }", occurrence: 1, after: "" }]] };
  const ret = (name, judgments, findings = []) => w(name, { 判定: judgments, 指摘: findings });
  const mo = path.join(D, "分かれた指摘.json");
  const und = path.join(D, "決まらなかった箇所.json");
  const split = run(["--design", design, "--out", mo, "--undecided", und,
    ret("11-1.json", [hit("Colors-01", "index.html", 12, "当たる", "本文の色が #999 で外れる。", f1), hit("Colors-01", "index.html", 30, "決まらない", "規則の文だけでは決まらない。")]),
    ret("11-2.json", [hit("Colors-01", "index.html", 12, "当たらない", "決まりの対象の外の行。"), hit("Colors-01", "index.html", 30, "当たらない", "対象の外。")])]);
  const sm = split.status === 0 ? JSON.parse(fs.readFileSync(mo, "utf8")) : [];
  t("判定を持つ返り値の「当たる」の指摘を読み、もう 1 人が「当たらない」と答えた指摘は、split が true で、両方の理由を持つ", split.status === 0 && sm.length === 1 && sm[0].single === true && sm[0].split === true && sm[0].split_yes === "本文の色が #999 で外れる。" && sm[0].split_no === "決まりの対象の外の行。");
  t("まとめた指摘は、直したあとの見た目と、変更の組の 2 件目からの変更を持ち、挙げた行の鍵は持たない", sm[0].after_look === "本文の文字の色が colors.text になる" && JSON.stringify(sm[0].other_changes) === JSON.stringify(f1.other_changes) && !("hit_key" in sm[0]));
  const um = JSON.parse(fs.readFileSync(und, "utf8"));
  t("「決まらない」と答えられ、「当たる」と答えた人がいない行は、決まらなかった箇所に残し、件数を出す", um.length === 1 && um[0].rule_id === "Colors-01" && um[0].line === 30 && um[0].reason === "規則の文だけでは決まらない。" && JSON.parse(split.stdout).undecided === 1);
  // 2 人とも「当たる」なら split ではない。1 人が「当たる」、もう 1 人が「決まらない」なら、single のままで split ではなく、決まらなかった箇所にも入らない。
  const both = run(["--design", design, "--out", mo, "--undecided", und, ret("12-1.json", [hit("Colors-01", "index.html", 12, "当たる", "外れる。", f1)]), ret("12-2.json", [hit("Colors-01", "index.html", 12, "当たる", "外れる。", { ...f1, line: 13 })])]);
  const bm = JSON.parse(fs.readFileSync(mo, "utf8"));
  t("2 人とも「当たる」と答えた指摘は、single も split も持たない", both.status === 0 && bm.length === 1 && bm[0].single === false && !("split" in bm[0]));
  const undec = run(["--design", design, "--out", mo, "--undecided", und, ret("13-1.json", [hit("Colors-01", "index.html", 12, "当たる", "外れる。", f1)]), ret("13-2.json", [hit("Colors-01", "index.html", 12, "決まらない", "判断できない。")])]);
  const um2 = JSON.parse(fs.readFileSync(und, "utf8"));
  t("1 人が「当たる」、もう 1 人が「決まらない」の指摘は、single のままで split にならず、決まらなかった箇所にも入らない", undec.status === 0 && JSON.parse(fs.readFileSync(mo, "utf8"))[0].single === true && !("split" in JSON.parse(fs.readFileSync(mo, "utf8"))[0]) && um2.length === 0);
  t("判定の「当たる」でない行(「当たらない」と「決まらない」)からは、指摘が出ない", (() => { const r2 = run(["--design", design, "--out", mo, ret("14-1.json", [hit("Colors-01", "index.html", 12, "当たらない", "対象の外。")]), ret("14-2.json", [hit("Colors-01", "index.html", 12, "決まらない", "判断できない。")])]); return r2.status === 0 && JSON.parse(fs.readFileSync(mo, "utf8")).length === 0; })());
  // 決めてもらう指摘の案ごとの見た目と変更は、案の並びのまま残る。
  const f2 = { ...color, line: 12, decision_needed: true, fix_after: ["a1", "a2"], after_look: ["見た目 1", "見た目 2"], other_changes: [[], [{ file: "style.css", before: "x", occurrence: 1, after: "y" }]] };
  const opt = run(["--design", design, "--out", mo, ret("15-1.json", [hit("Colors-01", "index.html", 12, "当たる", "外れる。", f2)]), ret("15-2.json", [hit("Colors-01", "index.html", 12, "当たる", "外れる。", f2)])]);
  const om = JSON.parse(fs.readFileSync(mo, "utf8"))[0];
  t("案が 2 つの指摘の after_look と other_changes は、案と同じ数で、案の順のまま残る", opt.status === 0 && JSON.stringify(om.fix_after) === JSON.stringify(["a1", "a2"]) && JSON.stringify(om.after_look) === JSON.stringify(["見た目 1", "見た目 2"]) && JSON.stringify(om.other_changes) === JSON.stringify(f2.other_changes));
  // 前の文を消すだけの直し(fix_after が空)も、まとめられる。
  const del = run(["--design", design, "--out", mo, ret("16-1.json", [hit("Colors-01", "index.html", 12, "当たる", "外れる。", { ...f1, fix_after: "", other_changes: undefined })]), ret("16-2.json", [])]);
  t("前の文を消すだけの直し(fix_after が空の文字列)の指摘をまとめる", del.status === 0 && JSON.parse(fs.readFileSync(mo, "utf8"))[0].fix_after === "");
}
{
  // もう 1 人が同じ箇所を別の規則で指摘したときと、同じ規則の重なる箇所を指摘したときの、分かれた印。
  const at12 = (rule_id, extra = {}) => ({ ...color, rule_id, rule_viewpoint: rule_id, line: 12, ...extra });
  const yes = (rule_id, line, reason, finding) => ({ rule_id, file: "index.html", line, verdict: "当たる", reason, finding });
  const no = (rule_id, line, reason, verdict = "当たらない") => ({ rule_id, file: "index.html", line, verdict, reason });
  const splitCase = (n, x, y) => { const o = path.join(D, `分かれた印-${n}.json`); const r2 = run(["--design", design, "--out", o, w(`${n}-1.json`, { 判定: x, 指摘: [] }), w(`${n}-2.json`, { 判定: y[0], 指摘: y[1] ?? [] })]); return r2.status === 0 ? JSON.parse(fs.readFileSync(o, "utf8")) : []; };
  const other = splitCase(21, [yes("Colors-01", 12, "色が外れる。", at12("Colors-01"))], [[no("Colors-01", 12, "対象の外の行。")], [at12("Colors-02")]]);
  t("もう 1 人が同じ箇所を別の規則で指摘し、single が false でも、split が true になる", other.length === 1 && other[0].single === false && other[0].related_rules.length === 1 && other[0].split === true);
  t("2 つ以上の規則をまとめた指摘の split_yes と split_no は、規則の番号で始まる", other[0].split_yes === "Colors-01: 色が外れる。" && other[0].split_no === "Colors-01: 対象の外の行。");
  const twoRules = splitCase(22, [yes("Colors-01", 12, "色が外れる。", at12("Colors-01"))], [[no("Colors-01", 12, "対象の外の行。"), yes("Colors-02", 12, "2 つ目のボタン。", at12("Colors-02"))]]);
  t("主でない規則に「当たる」と答えた人がいても、分かれた規則の理由だけを持つ", twoRules.length === 1 && twoRules[0].split_yes === "Colors-01: 色が外れる。");
  const cross = splitCase(23, [yes("Colors-01", 12, "色が外れる。", at12("Colors-01")), no("Colors-02", 12, "ボタンは 1 つ。")], [[no("Colors-01", 12, "対象の外の行。"), yes("Colors-02", 12, "2 つ目のボタン。", at12("Colors-02"))]]);
  t("2 人が互いの規則を「当たらない」としたときは、規則ごとの理由を空白でつなぐ", cross.length === 1 && cross[0].split_yes === "Colors-01: 色が外れる。 Colors-02: 2 つ目のボタン。" && cross[0].split_no === "Colors-01: 対象の外の行。 Colors-02: ボタンは 1 つ。");
  const sameRule = splitCase(24, [yes("Colors-01", 12, "色が外れる。", at12("Colors-01"))], [[no("Colors-01", 12, "対象の外の行。")], [at12("Colors-01")]]);
  t("同じ規則の重なる箇所を 2 人とも指摘したときは、split が付かない", sameRule.length === 1 && sameRule[0].single === false && !("split" in sameRule[0]) && !("split_no" in sameRule[0]));
  const sameBoth = splitCase(25, [yes("Colors-01", 12, "色が外れる。", at12("Colors-01")), yes("Colors-02", 12, "2 つ目のボタン。", at12("Colors-02"))], [[no("Colors-01", 12, "対象の外の行。"), no("Colors-02", 12, "ボタンは 1 つ。", "決まらない")]]);
  t("別の規則を「決まらない」とした答えは、分かれた理由に入れない", sameBoth.length === 1 && sameBoth[0].split_no === "Colors-01: 対象の外の行。");
  const joinedLines = splitCase(26, [yes("Colors-01", 12, "色が外れる。", at12("Colors-01")), yes("Colors-01", 13, "枠の色も外れる。", at12("Colors-01"))], [[no("Colors-01", 12, "対象の外の行。"), no("Colors-01", 13, "対象の外の行。")]]);
  t("1 つの規則の 2 つの行が分かれたときは、違う理由を空白でつなぎ、同じ理由を 1 回だけ書き、規則の番号を付けない", joinedLines.length === 1 && joinedLines[0].split_yes === "色が外れる。 枠の色も外れる。" && joinedLines[0].split_no === "対象の外の行。");
}
{
  // 同じ class の囲みを足すだけの、離れた 2 件。外側は見出しから結びの文までを、内側はフォームを囲む。
  const page = ["<main>", "<h1>注文</h1>", '<form id="f">', '<input name="q">', "</form>", "<p>以上</p>", "</main>", ""].join("\n");
  const pageFile = "src/order.html";
  const change = (before, after, extra = {}) => ({ file: pageFile, before, occurrence: 1, after, ...extra });
  const fix = (line, before, after, others = [], extra = {}) => ({ ...k, file: pageFile, line, quote: before, fix_before: before, fix_after: after, decision_needed: Array.isArray(after), other_changes: Array.isArray(after) ? others : [others], ...extra });
  const outer = (extra = {}) => fix(2, "<h1>注文</h1>", '<div class="box">\n<h1>注文</h1>', [change("<p>以上</p>", "<p>以上</p>\n</div>")], extra);
  const inner = (extra = {}) => fix(3, '<form id="f">', '<div class="box">\n<form id="f">', [change("</form>", "</form>\n</div>")], extra);
  let n = 0;
  const wrap = (x, y, html = page) => {
    w(pageFile, html);
    const o = path.join(D, `囲み-${++n}.json`);
    const r2 = run(["--design", design, "--root", D, "--out", o, ...[x, y].map((v, i) => (Array.isArray(v) ? rv : w)(`囲み-${n}-${i + 1}.json`, v))]);
    if (r2.status !== 0) console.log(r2.stdout, r2.stderr);
    return r2.status === 0 ? JSON.parse(fs.readFileSync(o, "utf8")) : [];
  };
  // 残った案を 1 つずつ当てたときに、囲み box が増える数。
  const boxes = (html, f) => [f.fix_after].flat().map((after, i) => [{ before: f.fix_before, after }, ...(f.other_changes?.[i] ?? [])].reduce((text, c) => text.replace(c.before, () => c.after), html).split('class="box"').length - html.split('class="box"').length);
  const one = wrap([outer()], [inner()]);
  t("同じ囲みを足すだけの、行の離れた 2 件は、2 人の指摘の 1 件になる", one.length === 1 && one[0].single === false);
  t("まとめた 1 件は、広い範囲を囲む方の案と変更と行の範囲だけを持ち、当てると囲みが 1 つ増える", one[0].line === 2 && one[0].line_end === 2 && one[0].fix_before === "<h1>注文</h1>" && one[0].other_changes[0].length === 1 && boxes(page, one[0]).join() === "1");
  t("2 件の並びの順を変えても、同じ案を残す", (() => { const x = wrap([inner()], [outer()]); return x.length === 1 && x[0].fix_before === one[0].fix_before; })());
  // 同じ中身の CRLF のファイルを作るため、LF を CRLF にする。
  t("改行が CRLF のファイルでも、1 件になる", wrap([outer()], [inner()], page.replace(/\n/g, "\r\n")).length === 1);
  const shell = page.replace("<main>", '<div id="m" class="page">').replace("</main>", "</div>");
  const addClass = fix(1, '<div id="m" class="page">', '<div id="m" class="page box">');
  t("今ある囲みに class を足す直しと、同じ class の囲みを足す直しは、1 件になる", (() => { const x = wrap([addClass], [inner()], shell); return x.length === 1 && x[0].single === false && x[0].line === 1; })());
  const deep = '<main>\n<div id="a">\n<p>上</p>\n  <div id="b">\n<p>下</p>\n  </div>\n</div>\n</main>\n';
  const onA = fix(2, '<div id="a">', '<div id="a" class="box">');
  const onB = fix(4, '  <div id="b">', '  <div id="b" class="box">');
  t("直す前の文の字下げの長さが違っても、外側の囲みに class を足す直しを残す", [wrap([onA], [onB], deep), wrap([onB], [onA], deep)].every((x) => x.length === 1 && x[0].line === 2));
  const whole = fix(1, "<main>", '<div class="box">\n<main>', [change("</main>", "</main>\n</div>")]);
  t("互いに入れ子になる 3 件は、1 件になり、当てると囲みが 1 つ増える", (() => { const x = wrap([whole, inner()], [outer()]); return x.length === 1 && x[0].line === 1 && boxes(page, x[0]).join() === "1"; })());
  const twoOptions = outer({ decision_needed: true, fix_after: ['<div class="box">\n<h1>注文</h1>', '<section class="box">\n<h1>注文</h1>'], other_changes: [[change("<p>以上</p>", "<p>以上</p>\n</div>")], [change("<p>以上</p>", "<p>以上</p>\n</section>")]] });
  t("案が 2 つでも、どの組も入れ子になれば 1 件になり、残る案のどれも囲みを 1 つだけ足す", (() => { const x = wrap([twoOptions], [inner()]); return x.length === 1 && x[0].fix_after.length === 2 && boxes(page, x[0]).join() === "1,1"; })());
  const mid = fix(4, '<input name="q">', '<input name="q" required>', [], { rule_id: "Colors-02" });
  t("離れた 2 件の間の行にある別の規則の指摘は、別の指摘のままで、同じ箇所の指摘にしない", (() => { const x = wrap([outer(), mid], [fix(5, "</form>", "</form>\n</div>", [change('<form id="f">', '<div class="box">\n<form id="f">')])]); return x.length === 2 && x.every((f) => !f.same_place_numbers && !f.related_rules); })());
  t("まとめた 2 件の片方を、もう 1 人が「当たらない」と答えていたら、single が false でも、両方の理由を持つ split が付く", (() => { const x = wrap({ 判定: [{ rule_id: "Colors-01", file: pageFile, line: 2, verdict: "当たる", reason: "囲みがない。", finding: outer() }], 指摘: [] }, { 判定: [{ rule_id: "Colors-01", file: pageFile, line: 2, verdict: "当たらない", reason: "見出しの行。" }], 指摘: [inner()] }); return x.length === 1 && x[0].single === false && x[0].split === true && x[0].split_yes === "囲みがない。" && x[0].split_no === "見出しの行。"; })());
  t("囲みでまとめた 2 件のどちらにも「当たらない」の答えがなければ、split が付かない", !("split" in one[0]));

  const stays = (name, x, y, html) => t(`${name}は、2 件のまま`, wrap([x], [y], html).length === 2);
  stays("ほかの属性も変える直し", outer(), inner({ fix_after: '<div class="box">\n<form id="f" novalidate>' }));
  stays("足す囲みに id も付ける直し", outer(), inner({ fix_after: '<div class="box" id="g">\n<form id="f">' }));
  stays("今ある class を外して、その class を足す直し", { ...addClass, fix_after: '<div id="m" class="box">' }, inner(), shell);
  stays("片方だけが余白の class も足す直し", outer(), inner({ fix_after: '<div class="box mt-10">\n<form id="f">' }));
  stays("片方だけがほかの class も足す直し", outer(), inner({ fix_after: '<div class="box wide">\n<form id="f">' }));
  stays("class を持たない囲みも足す直し", outer(), inner({ fix_after: '<div class="box">\n<div>\n<form id="f">', other_changes: [[change("</form>", "</form>\n</div>\n</div>")]] }));
  stays("片方が別のファイルの変更を持つ直し", outer(), inner({ other_changes: [[change("</form>", "</form>\n</div>"), { file: "src/order.css", before: ".box {}", occurrence: 1, after: ".box { border: 0; }" }]] }));
  const narrow = outer({ decision_needed: true, fix_after: ['<div class="box">\n<h1>注文</h1>', '<div class="box">\n<h1>注文</h1>\n</div>'], other_changes: [[change("<p>以上</p>", "<p>以上</p>\n</div>")], []] });
  stays("入れ子にならない案の組がある直し", narrow, inner());
  stays("並んだ囲みになる直し", fix(2, "<h1>注文</h1>", '<div class="box">\n<h1>注文</h1>\n</div>'), inner());
  stays("片方だけでも、元からある同じ囲みの中に入る直し", outer(), inner(), `<div class="box">${page.trim()}</div>\n`);
  stays("変更の位置が重なる直し", outer({ other_changes: [[change("</form>\n<p>以上</p>", "</form>\n<p>以上</p>\n</div>")]] }), inner());
  stays("2 件目からの変更の位置が決まらない直し", { ...addClass, other_changes: [[change('<div id="z">', '<div id="z" class="box">')]] }, inner(), shell);
  const twice = page.replace("<h1>注文</h1>\n", "<h1>注文</h1>\n<hr>\n<h1>注文</h1>\n");
  stays("引用から同じ近さに直す前の文が 2 つある直し", fix(3, "<h1>注文</h1>", '<div class="box">\n<h1>注文</h1>', [change("<p>以上</p>", "<p>以上</p>\n</div>")], { quote: "<hr>" }), { ...inner(), line: 5 }, twice);
  t("残す広い側の案が、同じ囲みを 2 か所に足す 2 件は、並びの順によらず 1 件になり、広い側の案を残す", (() => { const two = outer({ fix_after: '<div class="box">\n<h1>注文</h1>\n</div>\n<div class="box">' }); return [wrap([two], [inner()]), wrap([inner()], [two])].every((x) => x.length === 1 && x[0].line === 2 && x[0].single === false && boxes(page, x[0]).join() === "2"); })());
  stays("残さない狭い側の案が、同じ囲みを 2 か所に足す直し", outer(), fix(3, '<form id="f">', '<div class="box">\n<form id="f">', [change('<input name="q">', '<div class="box">\n<input name="q">\n</div>'), change("</form>", "</form>\n</div>")]));
  stays("閉じるタグのない囲みを足す直し", outer({ other_changes: [[]] }), inner());
  stays("中身のない要素を足す直し", outer(), inner({ fix_after: '<div class="box"></div>\n<form id="f">', other_changes: [[]] }));
  const nestedDiv = '<div>\n<p>上</p>\n<div>\n<p>下</p>\n</div>\n</div>\n';
  t("同じ文の、外側と内側の今ある囲みに同じ class を足す 2 件は、1 件になり、外側の直しを残す", (() => { const x = wrap([fix(3, "<div>", '<div class="box">', [], { occurrence: 2 })], [fix(1, "<div>", '<div class="box">')], nestedDiv); return x.length === 1 && x[0].line === 1; })());
  stays("違う規則の、同じ囲みを足す直し", outer(), inner({ rule_id: "Colors-02" }));
  const forms = '<main>\n<form id="a">\n</form>\n<form id="b">\n</form>\n</main>\n';
  const formBox = (line, id, occurrence) => fix(line, `<form id="${id}">`, `<div class="box">\n<form id="${id}">`, [change("</form>", "</form>\n</div>", { occurrence })]);
  t("並んだ 2 つの囲みと、その両方を囲む 1 つの囲みは、まとめずに 3 件のまま", wrap([formBox(2, "a", 1), formBox(4, "b", 2)], [whole], forms).length === 3);
}
{
  const bad = run(["--知らない引数のテスト"]);
  // 標準エラーが、「理由: 」の行と「ユーザーが次にすること: 」の行の 2 行を持つかを見る。
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
process.exit(failed);
