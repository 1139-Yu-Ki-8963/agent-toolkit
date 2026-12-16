#!/usr/bin/env node
// 目的: rank-options.js の決めてもらう指摘の案の並べ方と勧める案と、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の rank-options.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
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
const vars = w("vars.json", { vars: { "--text": [{ value: "#1A1A1C" }], "--pale": [{ value: "#cccccc" }], "--ink": [{ value: "#1A1A1C" }] } });
const measured = w("m.json", [{ url: "http://example.com/", width: 1440, page_background: "rgb(255, 255, 255)", contrast: [
  { selector: "p.note", text: "n", kind: "文字", color: "rgb(153, 153, 153)", background: "rgb(255, 255, 255)", ratio: 2.85 },
  { selector: "#name", text: "名前", kind: "placeholder", color: "rgb(170, 170, 170)", background: "rgb(255, 255, 255)", ratio: 2.32 },
] }]);
const base = { number: 1, decision_needed: true, file: "a.tsx", fix_before: "color: '#999999',", url: undefined };
const findings = w("f.json", [
  { ...base, number: 1, fix_after: ["color: 'var(--pale)',", "color: 'var(--text)',"] },
  { ...base, number: 2, fix_after: ["color: '#123456', // 先に DESIGN.md の colors に追加する", "color: 'var(--ink)',"] },
  { ...base, number: 3, fix_after: ["padding: 4px,", "margin: 0,"] },
  { ...base, number: 4, url: "http://example.com/", selector: "#name", fix_before: "", fix_after: ["#name::placeholder { color: var(--pale); }", "#name::placeholder { color: var(--text); }"] },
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
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
process.exit(failed);
