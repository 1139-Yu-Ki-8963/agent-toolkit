#!/usr/bin/env node
// 目的: SKILL.md の見出しの並びが、雛形の固定の見出し(題名、「## 全体像」から「## 使用するリファレンス」まで。「## できないこと」と「## 使い方の例」を含む)と、phase と step の見出し、「#### ユーザーに見せる文面」「#### 手順」「#### ── step <番号> の情報 ──」の並びと合うかを確かめる。
// 引数: "<SKILL.md のパス>"
// 読むもの: <SKILL.md のパス>
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に 1 件 1 行で出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、ファイルを読めない
import { readFileSync } from "node:fs";
const F = process.argv[2];
let text;
try { if (process.argv.length !== 3) throw new Error(`引数が 1 個でない(${process.argv.length - 2} 個)`); text = readFileSync(F, "utf8"); } catch (e) { console.error(`${e.code ? `${e.path} を読めない(${e.code})` : e.message}。使い方: node "<SKILL.md があるフォルダ>/scripts/check-heading-order.mjs" "<SKILL.md のパス>"`); process.exit(2); }
// 末尾の改行のあとの空の要素を除き、行の番号を 1 から数える。
const lines = text.split("\n"); if (lines.at(-1) === "") lines.pop();
let n = 0;
const row = (l, t, d) => { console.log(`| 雛形の本文 | ${t} | ${F}:${l} | ${d} |`); n++; };
// 雛形の固定の見出しを、並ぶ順に持つ。題名は「# 」で始まるかだけを見る。
const H = ["# <日本語名>", "## 全体像", "### 開始時の入力", "### 受け渡す値", "### 中間成果物", "### 最終出力", "### 流れ", "## できないこと", "## 使い方の例", "## 前提ツール", "## 使用するスクリプト", "## 使用するリファレンス"];
// 状態(P: phase の見出しの後、S: step の見出しの後、U: 表示の文面の後、T: 手順の後、I: 情報の後)ごとに、次に来るべき見出しの形。
const X = { P: "### step <番号> <step の名前>", S: "#### ユーザーに見せる文面 か #### 手順", U: "#### 手順", T: "#### ── step <番号> の情報 ──", I: "### step <番号> <step の名前> か ## phase <番号> <名前>" };
let fm = false, fe = "", k = 0, st = "", cur = "", NR = 0;
for (const s of lines) { NR++;
  if (NR === 1 && s === "---") { fm = true; continue; }
  if (fm) { if (s === "---") fm = false; continue; }
  // コードブロックの中の見出しの形の行は数えない。4 つの逆引用符の中の 3 つの逆引用符も、外側の終わりまで読み飛ばす。
  if (!fe && s.startsWith("```")) { fe = s.match(/^`+/)[0]; continue; }
  if (fe) { if (s === fe) fe = ""; continue; }
  if (!s.startsWith("#")) continue;
  if (k < H.length) { k++; if (k === 1 ? !/^# [^#]/.test(s) : s !== H[k - 1]) row(NR, H[k - 1], `「${s}」がある`); continue; }
  let y = "", ok = false; const f = s.trim().split(/[ \t]+/);
  if (/^## phase [0-9]+ /.test(s)) { y = "P"; ok = st === "I" || st === ""; }
  if (/^### step [0-9]+-[0-9]+ /.test(s)) { y = "S"; ok = st === "P" || st === "I"; cur = f[2]; }
  if (s === "#### ユーザーに見せる文面") { y = "U"; ok = st === "S"; }
  if (s === "#### 手順") { y = "T"; ok = st === "S" || st === "U"; }
  if (/^#### ── step [0-9]+-[0-9]+ の情報 ──$/.test(s)) { y = "I"; ok = st === "T" && f[3] === cur; }
  let w = st === "" ? "## phase 1 <名前>" : X[st]; if (st === "T") w = w.replace("<番号>", cur); if (!ok) row(NR, w, `「${s}」がある`); if (y) st = y;
}
if (k < H.length) row(NR, H[k], "見出しがない"); else if (st !== "I") row(NR, st === "" ? "## phase 1 <名前>" : X[st], "見出しがない");
process.exit(n > 0 ? 1 : 0);
