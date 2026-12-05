#!/usr/bin/env node
// merge-findings.js のテスト。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "merge-findings.js");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-merge-findings-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (name, body) => { const p = path.join(D, name); fs.writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body)); return p; };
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
const base = { rule_file: design, file: "index.html", occurrence: 1, rule_line: 99, rule_quote: "q", problem: "p", fix_before: "b", fix_after: "a", fix_reason: "r", decision_needed: false };
const color = { ...base, rule_id: "Colors-01", rule_viewpoint: "Colors-01", line: 12, quote: "color: #999;" };
const prim = { ...base, rule_id: "Colors-02", rule_viewpoint: "Colors-02", line: 20, quote: "<button class=p>" };
const shadow = { ...base, rule_id: "Elevation-01", rule_viewpoint: "Elevation-01", line: 30, quote: "box-shadow: 0 8px 24px;" };
const size = { ...base, rule_id: "Accessibility-01", rule_viewpoint: "x", line: 51, quote: "height: 32px;", url: "file:///a.html", width: [1440], selector: ".s", photo: ["写真/1-1440.png"], file_guessed: true };
const photo = { ...size, selector: "", width: 375, photo: "写真/1-375.png", photo_area: "上から 2 つ目の  カードのボタン" };
const a = w("1-1.json", [prim, color, size, shadow, photo, { ...photo, photo_area: "右上の閉じるボタン" }]);
const b = w("1-2.json", [{ ...color, line: 13 }, { ...size, file: "other.css", line: 2 }, { ...photo, width: [375], photo_area: " 上から 2 つ目の カードのボタン" }]);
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
const unknown = run(["--design", design, "--out", path.join(D, "u.json"), w("u1.json", [color, { ...color, rule_id: "Colors-09" }, { ...color, rule_id: "Accessibility-02" }])]);
const um = unknown.status === 0 ? JSON.parse(fs.readFileSync(path.join(D, "u.json"), "utf8")) : [];
t("今の DESIGN.md にない規則の番号と、消した規則の番号の指摘を外し、外した件数を出す", um.length === 1 && um[0].rule_id === "Colors-01" && JSON.parse(unknown.stdout).excluded === 2 && JSON.parse(unknown.stdout).total === 1);
const dup = run(["--design", design, "--out", path.join(D, "d.json"), a, a]);
const dm = dup.status === 0 ? JSON.parse(fs.readFileSync(path.join(D, "d.json"), "utf8")) : [];
t("同じパスを 2 回渡しても 1 回として読み、1 人だけの指摘を 2 人の指摘にしない", dm.find((x) => x.rule_id === "Colors-02").single === true);
const e = run(["--design", design, "--out", path.join(D, "e.json"), w("e1.json", []), w("e2.json", [])]);
t("2 人とも 0 件なら空の配列と 0 件の件数を出す", e.status === 0 && fs.readFileSync(path.join(D, "e.json"), "utf8").trim() === "[]" && JSON.parse(e.stdout).total === 0);
t("引数が足りないと終了コード 2", run(["--design", design, a]).status === 2);
t("配列でない返り値は終了コード 2", run(["--design", design, "--out", path.join(D, "x.json"), w("obj.json", {})]).status === 2);
t("DESIGN.md がないと終了コード 2", run(["--design", path.join(D, "none.md"), "--out", path.join(D, "y.json"), a]).status === 2);
const sa = w("s1.json", [{ ...color, quote: "color:  red;\n  margin: 0;" }]);
const sb = w("s2.json", [{ ...color, quote: " color: red;\tmargin: 0; " }]);
const so = path.join(D, "s.json");
const sr = run(["--design", design, "--out", so, sa, sb]);
const sm = sr.status === 0 ? JSON.parse(fs.readFileSync(so, "utf8")) : [];
t("quote の空白の並び(半角の空白、タブ、改行)だけが違う 2 件は 1 件にまとめ、quote は 1 人目の文字列のまま残す", sm.length === 1 && sm[0].single === false && sm[0].quote === "color:  red;\n  margin: 0;");
process.exit(failed);
