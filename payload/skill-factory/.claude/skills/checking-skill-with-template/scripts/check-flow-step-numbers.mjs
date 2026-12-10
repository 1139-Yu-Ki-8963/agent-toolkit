#!/usr/bin/env node
// 目的: SKILL.md の流れの表の step の範囲と、「## phase」と「### step」の見出しの番号が合うかと、phase と step の番号が 1 から空きなく並ぶかを確かめる。
// 引数: "<SKILL.md のパス>"
// 読むもの: <SKILL.md のパス>
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に 1 件 1 行で出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、ファイルを読めない
import { readFileSync } from "node:fs";
const F = process.argv[2];
let text;
try { if (process.argv.length !== 3) throw new Error(`引数が 1 個でない(${process.argv.length - 2} 個)`); text = readFileSync(F, "utf8"); } catch (e) { console.error(`${e.code ? `${e.path} を読めない(${e.code})` : e.message}。使い方: node "<SKILL.md があるフォルダ>/scripts/check-flow-step-numbers.mjs" "<SKILL.md のパス>"`); process.exit(2); }
// 末尾の改行のあとの空の要素を除き、行の番号を 1 から数える。コードブロックの中の見出しと表は数えない。
const lines = text.split("\n"); if (lines.at(-1) === "") lines.pop();
let n = 0;
const row = (l, t, d) => { console.log(`| この雛形で作るスキルが守ること | ${t} | ${F}:${l} | ${d} |`); n++; };
const A = "phase は 1 から、各 phase の step は 1 から空きなく並ぶ。", B = "流れの表、行き先、中止の文面の中の番号は、見出しの番号と一致する。";
let fe = "", fl = false, np, NR = 0; const fp = [], fr = [], fn = [], hl = {}, ns = {};
for (const s of lines) { NR++;
  if (!fe && s.startsWith("```")) { fe = s.match(/^`+/)[0]; continue; }
  if (fe) { if (s === fe) fe = ""; continue; }
  if (s === "### 流れ") { fl = true; continue; }
  if (s.startsWith("#")) fl = false;
  // 流れの表の行は、1 列目が phase の番号の数字なので、「| 数字 |」で始まる行だけを表の行とし、列の名前の行と区切りの行を外す。
  // 前後の空白を含めた縦線で区切ると、先頭の空の要素が c[0] になり、c[1] が phase の番号、c[2] が名前、c[3] が step の範囲になる。
  if (fl && /^\| [0-9]+ \|/.test(s)) { const c = s.split(/ *\| */); fp.push(c[1]); fr.push(c[3]); fn.push(NR); continue; }
  if (s.startsWith("## phase ")) { const p = s.trim().split(/[ \t]+/)[2]; if (Number(p) !== Number(np ?? 0) + 1) row(NR, A, `phase ${p} の前の phase が ${np ?? ""}`); np = p; hl[np] = NR; continue; }
  if (s.startsWith("### step ")) { const t = s.trim().split(/[ \t]+/)[2], sp = t.split("-"), k = ns[np] ?? 0; if (sp[0] !== String(np) || Number(sp[1]) !== k + 1) row(NR, A, `見出しの step ${t} が、並びでは step ${np ?? ""}-${k + 1} の位置にある`); ns[np] = Number(sp[1]); }
}
if (!fp.length) row(NR, B, "流れの表の行がない");
const ok = {};
for (let i = 0; i < fp.length; i++) { const p = fp[i]; ok[p] = 1; const w = (ns[p] ?? 0) > 1 ? `${p}-1 から ${p}-${ns[p]}` : `${p}-1`;
  if (!(p in hl)) row(fn[i], B, `phase ${p} の見出しがない`); else if (fr[i] !== w) row(fn[i], B, `流れの表の step は ${fr[i]}、見出しの step は ${w}`); }
for (const p in hl) if (!(p in ok)) row(hl[p], B, `phase ${p} の行が流れの表にない`);
process.exit(n > 0 ? 1 : 0);
