#!/usr/bin/env node
// compare-findings.js のテスト。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "compare-findings.js");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-compare-findings-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (rel, body) => { const p = path.join(D, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body)); return p; };
const f = (n, id, quote, file = "a.css") => ({ number: n, weight: "直す", single: false, rule_file: "DESIGN.md", rule_id: id, rule_line: 10, rule_viewpoint: `${id}: 規則の文`, file, line: n, quote, occurrence: 1,
  rule_quote: "q", problem: "p", fix_before: "b", fix_after: "a", fix_reason: "r", decision_needed: false });
const block = (id) => [`### ${id}: 規則の文`, "- 出典: S1 「x」", "- 重さ: 直す", "- 確かめる場所: コード", "- 合格の例: a", "- 違反の例: b", ""];
const design = w("DESIGN.md", ["---", "version: alpha", "name: t", "colors:", "  primary: \"#0017C1\"", "---", "", "## Overview", "", "## Colors", "", ...block("Colors-01"), "## Layout", "", ...block("Layout-01"),
  "## Components", "", ...block("Components-01"), ...block("Components-02"), "### Components-03: (消した規則)", "", "## Motion", "", ...block("Motion-01"), ...block("Motion-02"), "## Sources", "", "- S1: t の決まり(場所: rules.md、version: 0000)"].join("\n"));
const notFix = w("直さないと決めた箇所の一覧.md", ["# 直さないと決めた箇所の一覧", "", "| 引用 | 規則の観点 | 理由 |", "|---|---|---|", "| `margin:  0;` | Layout-01: 規則の文 | 決まりの外の画面 |"].join("\n"));
const R = path.join(D, "results");
const prev = w("results/指摘の一覧.json", [f(1, "Components-01", "outline: none;"), f(2, "Colors-01", "color: #999;"), f(3, "Layout-01", "height: 32px;"),
  f(4, "Colors-01", "color: #888;", "other.css"), f(5, "Layout-01", "margin: 0;"), f(6, "Components-03", "border: 0;"), f(10, "Motion-01", "transition: all;", "b.css")]);
w("results/調べ直し-2/調べ直しの結果.json", [f(7, "Motion-01", "x")]);
const cur = w("cur.json", [{ ...f(1, "Colors-01", "color: #999;"), line: 30, rule_line: 12 }, f(2, "Motion-02", "transition: all;"), f(3, "Components-02", "outline: 0;")]);
const out = path.join(D, "突き合わせた結果.json");
const args = ["--previous", prev, "--results", R, "--out", out, "--design", design, "--not-fix", notFix, "--checked", path.join(D, "src", "a.css"), "--checked", "b.css", cur];
const r = run(args);
t("終了コード 0", r.status === 0);
const x = r.status === 0 ? JSON.parse(fs.readFileSync(out, "utf8")) : {};
t("前にあって今なく、ほかの 3 つに当たらない指摘は直った", x.fixed.map((v) => v.number).join() === "1,3,10");
t("今回照合していないファイルの指摘は範囲の外", x.out_of_range.map((v) => v.number).join() === "4");
t("直さないと決めた箇所の一覧の引用と規則の観点に当たる指摘は直さないと決めた", x.not_fix.map((v) => v.number).join() === "5");
t("今の DESIGN.md にない規則と消した規則の指摘は規則が消えた", x.rule_removed.map((v) => v.number).join() === "6");
t("両方にある指摘は残っているで、番号を前のまま変えない", x.remaining.length === 1 && x.remaining[0].number === 2 && x.remaining[0].status === "残っている");
t("前になくて今ある指摘は新しく出たで、すべての回の最も大きい番号の続きを付ける", x.new.map((v) => v.number).join() === "11,12" && x.new.every((v) => v.status === "新しく出た"));
const s = r.status === 0 ? JSON.parse(r.stdout) : {};
t("4 つに分けた番号と残りの件数を標準出力に出す", s.fixed.join() === "1,3,10" && s.out_of_range.join() === "4" && s.not_fix.join() === "5" && s.rule_removed.join() === "6" && s.remaining_count === 3);
const scr = { ...f(8, "Colors-01", ""), url: "http://localhost/a", width: 375, selector: ".x", photo: "p.png", file_guessed: true };
const sp = w("s/p.json", [scr]);
const so = (u) => { const o = path.join(D, `s-${u.length}.json`); run(["--previous", sp, "--results", path.join(D, "s"), "--out", o, "--design", design, ...u, w("s/c.json", [])]); return JSON.parse(fs.readFileSync(o, "utf8")); };
t("画面の指摘は、URL が今回の画面の URL にあれば直った、なければ範囲の外", so(["--url", "http://localhost/a"]).fixed.length === 1 && so([]).out_of_range.length === 1);
const ph = { ...scr, selector: "", photo_area: "右上の閉じるボタン" };
const pnf = w("ph/nf.md", "| 引用 | 規則の観点 | 理由 |\n|---|---|---|\n| `http://localhost/a の 右上の閉じるボタン` | Colors-01: 規則の文 | 飾り |\n");
const po = path.join(D, "ph.json");
run(["--previous", w("ph/p.json", [ph]), "--results", path.join(D, "ph"), "--out", po, "--design", design, "--not-fix", pnf, "--url", "http://localhost/a", w("ph/c.json", [])]);
t("写真の指摘は、引用が「<url> の <写真の中の場所>」の行で直さないと決めたに入る", JSON.parse(fs.readFileSync(po, "utf8")).not_fix.length === 1);
const e = run(["--previous", w("e/p.json", []), "--results", path.join(D, "e"), "--out", path.join(D, "e.json"), "--design", design, w("e/c.json", [])]);
const ex = e.status === 0 ? JSON.parse(fs.readFileSync(path.join(D, "e.json"), "utf8")) : {};
t("両方が 0 件なら、すべて 0 件で、直さないと決めた箇所の一覧がなくても終了コード 0", e.status === 0 && ex.fixed.length === 0 && ex.new.length === 0 && ex.remaining.length === 0);
t("前の回の json がないと終了コード 2", run(["--previous", path.join(D, "none.json"), "--results", R, "--out", out, "--design", design, cur]).status === 2);
t("--design がないと終了コード 2", run(["--previous", prev, "--results", R, "--out", out, cur]).status === 2);
t("引数が足りないと終了コード 2", run(["--previous", prev, cur]).status === 2);
process.exit(failed);
