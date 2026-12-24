#!/usr/bin/env node
// 目的: rank-options.js の決めてもらう指摘の案の並べ方と勧める案と、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の rank-options.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { AJV_SKIP } = require("./ajv-skip.mjs");
if (AJV_SKIP) { console.log(`飛ばした: ${AJV_SKIP}`); process.exit(0); }
const S = path.join(__dirname, "..", "rank-options.js");
const { parseColor, blend, readTokenColors, resolveVars } = require(S);
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-rank-options-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (name, body) => { const p = path.join(D, name); fs.writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body)); return p; };

t("#rgb、#rrggbbaa、rgba()、transparent を読む", parseColor("#fff").r === 255 && Math.abs(parseColor("#00000080").a - 128 / 255) < 1e-9 && parseColor("rgba(0, 0, 0, 0.5)").a === 0.5 && parseColor("transparent").a === 0);
const mixed = blend({ r: 255, g: 255, b: 255, a: 0.5 }, { r: 0, g: 0, b: 0, a: 1 });
t("半透明の色を下の色に重ねる", Math.round(mixed.r) === 128 && mixed.a === 1);
t("CSS の変数を、変数の一覧の値でたどって置き換える", resolveVars("color: var(--a);", { "--a": [{ value: "var(--b)" }], "--b": [{ value: "#111111" }] }) === "color: #111111;");
const design = w("DESIGN.md", ["---", "version: alpha", "name: t", "colors:", "  primary: \"#d4af37\"", "  text: \"#1A1A1C\"", "  panel: rgba(255, 255, 255, 0.04)", "rounded:", "  sm: 4px", "---", "", "## Colors", ""].join("\n"));
t("front matter の colors の値を読む", readTokenColors(design).length === 3);
const def = (value) => [{ file: "a.css", line: 1, value }];
const vars = w("vars.json", { root: "/p", vars: { "--text": def("#1A1A1C"), "--pale": def("#cccccc"), "--ink": def("#1A1A1C") }, insert_target: "a.css" });
const measured = w("m.json", [{ url: "/login", number: 1, width: 1440, photo: "/w/1-1440.png", 利用者: "u", 権限のグループ: null, 要素の数: 0, 要素: [], page_background: "rgb(255, 255, 255)", contrast: [
  { selector: "p.note", text: "n", kind: "文字", color: "rgb(153, 153, 153)", background: "rgb(255, 255, 255)", ratio: 2.85 },
  { selector: "#name", text: "名前", kind: "placeholder", color: "rgb(170, 170, 170)", background: "rgb(255, 255, 255)", ratio: 2.32 },
] }]);
// 一覧の指摘.json の形のファイルが決める欄をすべて持つ指摘
const base = { number: 1, weight: "直す", single: false, rule_id: "Colors-01", rule_line: 1, rule_viewpoint: "Colors-01: 色", rule_quote: "色", file: "a.tsx", line: 1, line_end: 1, quote: "color: '#999999',", occurrence: 1, problem: "色が薄い。", fix_before: "color: '#999999',", fix_reason: "読めるようにするため。", decision_needed: true, checked_by: ["code"], kind: "replace", insert_after: "", fingerprint: `fileQuote/v1:${"0".repeat(32)}`, comparison: "新しく出た", display: "新しく出た(書き換えていない行)", note: "", status: "新しく出た", fixed_line: false, not_found_again: false };
const findings = w("f.json", [
  { ...base, number: 1, fix_after: ["color: 'var(--pale)',", "color: 'var(--text)',"] },
  { ...base, number: 2, fix_after: ["color: '#123456', // 先に DESIGN.md の colors に追加する", "color: 'var(--ink)',"] },
  { ...base, number: 3, fix_after: ["padding: 4px,", "margin: 0,"] },
  { ...base, number: 4, url: "/login", selector: "#name", fix_before: "", fix_after: ["#name::placeholder { color: var(--pale); }", "#name::placeholder { color: var(--text); }"] },
  { ...base, number: 5, decision_needed: false, fix_after: "color: 'var(--text)'," },
]);
const out = path.join(D, "r.json");
const r = run(["--findings", findings, "--design", design, "--css-vars", vars, "--measured", measured, "--out", out]);
t("終了コード 0", r.status === 0);
const x = r.status === 0 ? JSON.parse(fs.readFileSync(out, "utf8")) : [];
const of = (n) => x.find((y) => y.number === n);
t("決めてもらう指摘だけを並べる", x.length === 4 && !of(5));
t("文字の色を変える案は、測った値の背景との比が 4.5:1 以上の案を勧める", of(1).recommended === 2 && of(1).options[0].ratio_ok === false && of(1).options[1].ratio_ok === true);
t("トークンにない色を書く案と DESIGN.md を書き換える案は、後に回す", of(2).recommended === 2 && of(2).options[0].uses_known_values === false && of(2).options[0].changes_design_md === true);
t("色を変えない案だけのときは、案 1 を勧める", of(3).recommended === 1 && of(3).options.every((o) => o.ratio === null));
t("画面の指摘は、セレクタと placeholder の測った値の背景で比を出す", of(4).recommended === 2 && of(4).options[1].ratio > 4.5);
const nm = run(["--findings", findings, "--design", design, "--css-vars", vars, "--out", path.join(D, "n.json")]);
t("測った値がないときは、比を出さずに基準 (a) と (b) と案の順で決める", nm.status === 0 && JSON.parse(fs.readFileSync(path.join(D, "n.json"), "utf8")).find((y) => y.number === 1).recommended === 1);
t("引数が足りないと終了コード 2", run(["--findings", findings]).status === 2);
{
  const bad = run(["--知らない引数のテスト"]);
  // 標準エラーが、「理由: 」の行と「ユーザーが次にすること: 」の行の 2 行を持つかを見る。
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
process.exit(failed);
