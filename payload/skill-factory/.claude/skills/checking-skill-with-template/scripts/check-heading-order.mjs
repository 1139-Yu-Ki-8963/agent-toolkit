#!/usr/bin/env node
// 目的: SKILL.md の見出しの並びが、雛形の固定の見出し(題名、「## 全体像」から「## 前提ツール」まで。「### 中間成果物」「### 流れ」「## 使用するスクリプト」「## 使用するリファレンス」は、なくてもよい)と、phase と、末尾に 6 つの角括弧のどれかを持つ step の見出しの並びと合うかと、表「### 受け渡す値」と step の小見出しを持たないかと、assets/手順の進め方/流れ.md と assets/guide/構成.md の見出しが雛形の形かを確かめる。
// 引数: "<SKILL.md のパス>"
// 読むもの: <SKILL.md のパス>、同じフォルダの assets/手順の進め方/流れ.md と assets/guide/構成.md(あるときだけ)
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に 1 件 1 行で出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、ファイルを読めない
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
const F = process.argv[2];
let text;
try { if (process.argv.length !== 3) throw new Error(`引数が 1 個でない(${process.argv.length - 2} 個)`); text = readFileSync(F, "utf8"); } catch (e) { console.error(`${e.code ? `${e.path} を読めない(${e.code})` : e.message}。使い方: node "<SKILL.md があるフォルダ>/scripts/check-heading-order.mjs" "<SKILL.md のパス>"`); process.exit(2); }
let n = 0;
const row = (file, l, t, d) => { console.log(`| 雛形の本文 | ${t} | ${file}:${l} | ${d} |`); n++; };
// 見出しの行を、行の番号と組にして返す。フロントマターとコードブロックの中の行は数えない。4 つの逆引用符の中の 3 つの逆引用符も、外側の終わりまで読み飛ばす。
const headings = (body) => {
  const lines = body.replace(/\r\n/g, "\n").split("\n"); if (lines.at(-1) === "") lines.pop();
  const out = []; let fm = false, fe = "";
  lines.forEach((s, i) => {
    if (i === 0 && s === "---") { fm = true; return; }
    if (fm) { if (s === "---") fm = false; return; }
    if (!fe && s.startsWith("```")) { fe = s.match(/^`+/)[0]; return; }
    if (fe) { if (s === fe) fe = ""; return; }
    if (s.startsWith("#")) out.push({ s, l: i + 1 });
  });
  return { out, last: lines.length };
};
const BRACKET = "(固定|AI|繰り返し|やり直し|ユーザー確認|委任)";
const STEP = new RegExp(`^### step [0-9]+-[0-9]+ \\S.* \\[${BRACKET}\\]$`);
const R_PASS = "規約集 skill-template-rule の規則「開始時の入力の表と、受け渡す値の書き方と、中間成果物の表」";
const R_STEP = "規約集 skill-template-rule の規則「step の見出しと本文の形」";

// SKILL.md の固定の見出しを、並ぶ順に持つ。opt の見出しは、assets/guide/構成.md に置いてよいので、なくてもよい。題名は「# 」で始まるかだけを見る。
const H = [["# <日本語名>"], ["## 全体像"], ["### 開始時の入力"], ["### 中間成果物", 1], ["### 最終出力"], ["### 流れ", 1], ["## できないこと"], ["## 使い方の例"], ["## 前提ツール"], ["## 使用するスクリプト", 1], ["## 使用するリファレンス", 1]];
const same = (j, s) => (j === 0 ? /^# [^#]/.test(s) : s === H[j][0]);
const { out: hs, last } = headings(text);
let k = 0, inPhase = false, phases = 0, stepOk = false;
for (const { s, l } of hs) {
  if (!inPhase && /^## phase /.test(s)) {
    for (let j = k; j < H.length; j++) if (!H[j][1]) row(F, l, H[j][0], "見出しがない");
    k = H.length; inPhase = true;
  }
  if (!inPhase) {
    if (s === "### 受け渡す値") { row(F, l, R_PASS, "「### 受け渡す値」がある(SKILL.md は表「受け渡す値」を持たない)"); continue; }
    let j = k; while (j < H.length && !same(j, s)) j++;
    if (j === H.length) { row(F, l, k < H.length ? H[k][0] : "## phase 1 <名前>", `「${s}」がある`); continue; }
    for (let x = k; x < j; x++) if (!H[x][1]) row(F, l, H[x][0], `見出しがない(「${s}」の前にある)`);
    k = j + 1; continue;
  }
  if (/^## phase [0-9]+ \S/.test(s)) { phases++; stepOk = true; continue; }
  if (/^### step /.test(s)) {
    if (!stepOk) row(F, l, "## phase <番号> <名前>", `「${s}」の前に phase の見出しがない`);
    else if (!STEP.test(s)) row(F, l, R_STEP, `「${s}」が、「### step <番号> <step の名前> [<角括弧の名前>]」の形でない(角括弧は、固定、AI、繰り返し、やり直し、ユーザー確認、委任のどれか)`);
    continue;
  }
  if (/^####/.test(s)) { row(F, l, R_STEP, `「${s}」がある(step は小見出しを持たない)`); continue; }
  row(F, l, "## phase <番号> <名前> か ### step <番号> <step の名前> [<角括弧の名前>]", `「${s}」がある`);
}
if (!inPhase) { for (let j = k; j < H.length; j++) if (!H[j][1]) row(F, last, H[j][0], "見出しがない"); row(F, last, "## phase 1 <名前>", "見出しがない"); }

// assets/手順の進め方/流れ.md は、題名、「## 目次」、「### step <番号> <step の名前> [固定]」の見出しだけを、この順に持つ(規約集 skill-template-rule の規則「手順の進め方のスクリプトが行う step」)。
const base = dirname(F);
const R_FLOW = "規約集 skill-template-rule の規則「手順の進め方のスクリプトが行う step」";
const FLOW = join(base, "assets", "手順の進め方", "流れ.md");
if (existsSync(FLOW)) {
  const { out } = headings(readFileSync(FLOW, "utf8"));
  out.forEach(({ s, l }, i) => {
    if (i === 0) { if (!/^# [^#]/.test(s)) row(FLOW, l, "# <題名>", `「${s}」がある`); return; }
    if (i === 1) { if (s !== "## 目次") row(FLOW, l, R_FLOW, `題名の次の見出しが「## 目次」でない(「${s}」がある)`); if (s === "## 目次") return; }
    if (!/^### step [0-9]+-[0-9]+ \S.* \[固定\]$/.test(s)) row(FLOW, l, R_FLOW, `「${s}」が、「### step <番号> <step の名前> [固定]」の形でない`);
  });
  if (out.length < 2) row(FLOW, 1, R_FLOW, "題名と「## 目次」の見出しがない");
}

// assets/guide/構成.md は、題名と「## 目次」のあとに、雛形の「guide の構成の雛形」の見出しのうち、SKILL.md に置かなかったものを、この順に持つ。
const R_LAYOUT = "雛形 skill-template の章「guide の構成の雛形」";
const LAYOUT = join(base, "assets", "guide", "構成.md");
if (existsSync(LAYOUT)) {
  const G = ["## 目次", "### 中間成果物", "### 流れ", "### 確認の決め方", "## 見本を作るコマンド", "## 使用するスクリプト", "## 使用するリファレンス"];
  const { out } = headings(readFileSync(LAYOUT, "utf8"));
  let g = 0;
  out.forEach(({ s, l }, i) => {
    if (i === 0) { if (!/^# [^#]/.test(s)) row(LAYOUT, l, "# <題名>", `「${s}」がある`); return; }
    const j = G.indexOf(s, g);
    if (j === -1) { row(LAYOUT, l, R_LAYOUT, G.includes(s) ? `「${s}」の位置が雛形の順でない` : `「${s}」がある(雛形にない見出し)`); return; }
    g = j + 1;
  });
}
process.exit(n > 0 ? 1 : 0);
