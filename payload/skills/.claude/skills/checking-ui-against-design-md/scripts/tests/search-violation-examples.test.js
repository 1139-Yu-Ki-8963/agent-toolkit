#!/usr/bin/env node
// 目的: search-violation-examples.js の違反の例から作る検索の形と、画面のファイルの行への当て方と、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の search-violation-examples.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "search-violation-examples.js");
const { patternsOf } = require(S);
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-search-violation-examples-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (rel, body) => { const p = path.join(D, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); return p; };
const hit = (bad, line) => patternsOf(bad).some((re) => re.test(line));

t("border-radius: 8px が borderRadius: 8, と border-radius: 8px; と borderRadius: '8px' に当たる", hit("`border-radius: 8px`", "  borderRadius: 8,") && hit("`border-radius: 8px`", "border-radius: 8px;") && hit("`border-radius: 8px`", "borderRadius: '8px'"));
t("color: #999999 が別の 16 進の色の color: '#a0522d', に当たる", hit("`color: #999999`", "  color: '#a0522d',"));
t("color: #999999 が backgroundColor と background-color に当たらない", !hit("`color: #999999`", "backgroundColor: '#fff'") && !hit("`color: #999999`", "background-color: #fff;"));
t("outline: none; が outline: 'none' と outline:none に当たる", hit("`outline: none;`", "outline: 'none',") && hit("`outline: none;`", "a{outline:none}"));
t("border-radius: 0 が borderRadius: 0.5 に当たらない", !hit("`border-radius: 0`", "borderRadius: 0.5,"));
t("値が 2 語以上の宣言が、引用符で囲んだ値に当たる", hit("`border: 1px dashed #aaaaaa`", "border: '1px dashed #eeddaa',"));
t("宣言でないコードは、空白をそろえた文字どおりの形で当たる", hit("`skewX(-20deg)`", "transform: 'skewX(-20deg)'") && hit("`\"FILL\" 1`", "fontVariationSettings: '\"FILL\"  1'"));
t("逆引用符の中のコードがない違反の例は検索の形を持たない", patternsOf("白の背景に薄い文字").length === 0);

const design = w("DESIGN.md", ["---", "version: alpha", "name: t", "colors:", "  primary: \"#0017C1\"", "---", "", "## Colors", "",
  "### Colors-01: 色はトークンで書く", "- 出典: S1 「x」", "- 重さ: 直す", "- 確かめる場所: コード", "- 合格の例: `color: var(--text)`", "- 違反の例: `color: #999999`", "",
  "### Colors-02: 文字と背景の比は 4.5:1 以上とする", "- 出典: S1 「y」", "- 重さ: 直す", "- 確かめる場所: 画面", "- 合格の例: a", "- 違反の例: `color: #999999`", "",
  "## Shapes", "", "### Shapes-01: 角の丸みは rounded.sm とする", "- 出典: S1 「z」", "- 重さ: 直す", "- 合格の例: `border-radius: 4px`", "- 違反の例: `border-radius: 8px`", ""].join("\n"));
const page = w("src/Page.tsx", ["const card = {", "  borderRadius: 8,", "  color: '#a0522d',", "}"].join("\n"));
const out = path.join(D, "hits.json");
const r = run(["--design", design, "--out", out, page]);
t("終了コード 0", r.status === 0);
const hits = r.status === 0 ? JSON.parse(fs.readFileSync(out, "utf8")) : [];
t("確かめる場所がコードの規則と、確かめる場所の行がない規則(コードと画面とする)の当たりを、規則の番号、ファイル、行、行の文で出す", hits.some((h) => h.rule_id === "Colors-01" && h.line === 3 && h.file === page && h.text === "color: '#a0522d',") && hits.some((h) => h.rule_id === "Shapes-01" && h.line === 2));
t("確かめる場所が画面の規則は検索しない", !hits.some((h) => h.rule_id === "Colors-02"));
t("標準出力に件数を出す", r.stdout.includes(`当たった: ${hits.length} 件`));
t("引数が足りないと終了コード 2", run(["--design", design, page]).status === 2);
t("ない画面のファイルは終了コード 2", run(["--design", design, "--out", out, path.join(D, "none.tsx")]).status === 2);
{
  const bad = run(["--知らない引数のテスト"]);
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
process.exit(failed);
