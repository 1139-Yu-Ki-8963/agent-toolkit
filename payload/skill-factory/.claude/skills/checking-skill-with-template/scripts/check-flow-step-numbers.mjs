#!/usr/bin/env node
// 目的: SKILL.md と assets/手順の進め方/流れ.md の「### step」の見出しを合わせた番号が、phase は 1 から、各 phase の step は 1 から空きなく重なりなく並ぶかと、流れの表(SKILL.md か assets/guide/構成.md の「### 流れ」)の step の範囲と行き先「→ step <番号>」が、見出しの番号と合うかを確かめる。
// 引数: "<SKILL.md のパス>"
// 読むもの: <SKILL.md のパス>、同じフォルダの assets/手順の進め方/流れ.md と assets/guide/構成.md(あるときだけ)
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に 1 件 1 行で出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、ファイルを読めない
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
const F = process.argv[2];
let text;
try { if (process.argv.length !== 3) throw new Error(`引数が 1 個でない(${process.argv.length - 2} 個)`); text = readFileSync(F, "utf8"); } catch (e) { console.error(`${e.code ? `${e.path} を読めない(${e.code})` : e.message}。使い方: node "<SKILL.md があるフォルダ>/scripts/check-flow-step-numbers.mjs" "<SKILL.md のパス>"`); process.exit(2); }
let n = 0;
const row = (file, l, t, d) => { console.log(`| この雛形で作るスキルが守ること | ${t} | ${file}:${l} | ${d} |`); n++; };
const A = "規約集 skill-template-rule の規則「phase と step の番号」の、phase は 1 から、各 phase の step は 1 から、SKILL.md と流れ.md を合わせて空きなく並ぶ。";
const B = "規約集 skill-template-rule の規則「phase と step の番号」の、流れの表、行き先の番号は、SKILL.md か流れ.md の見出しの番号と一致する。";
// 行を、コードブロックの中を空にして返す。行の番号は 1 から数える。
const plain = (body) => { const ls = body.replace(/\r\n/g, "\n").split("\n"); if (ls.at(-1) === "") ls.pop(); let fe = ""; return ls.map((s) => { if (!fe && s.startsWith("```")) { fe = s.match(/^`+/)[0]; return ""; } if (fe) { if (s === fe) fe = ""; return ""; } return s; }); };
const base = dirname(F);
const FLOW = join(base, "assets", "手順の進め方", "流れ.md"), LAYOUT = join(base, "assets", "guide", "構成.md");
const files = [[F, plain(text)]];
if (existsSync(FLOW)) files.push([FLOW, plain(readFileSync(FLOW, "utf8"))]);
const L = existsSync(LAYOUT) ? plain(readFileSync(LAYOUT, "utf8")) : null;

// SKILL.md の phase の見出しと、両方のファイルの step の見出しを集める。流れ.md の目次の「- step」の行は、見出しでないので数えない。
const hl = {}, steps = {}; let last = 0;
const S = files[0][1];
S.forEach((s, i) => {
  if (!s.startsWith("## phase ")) return;
  const p = s.trim().split(/[ \t]+/)[2];
  if (Number(p) !== last + 1) row(F, i + 1, A, `phase ${p} の前の phase が ${last || "ない"}`);
  last = Number(p); hl[p] = i + 1;
});
for (const [file, ls] of files) {
  let np;
  ls.forEach((s, i) => {
    if (file === F && s.startsWith("## phase ")) { np = s.trim().split(/[ \t]+/)[2]; return; }
    const m = s.match(/^### step ([0-9]+)-([0-9]+) /);
    if (!m) return;
    if (file === F && m[1] !== String(np)) row(file, i + 1, A, `見出しの step ${m[1]}-${m[2]} が、phase ${np ?? "なし"} の章にある`);
    (steps[m[1]] ??= []).push({ k: Number(m[2]), file, l: i + 1 });
  });
}
for (const p of Object.keys(steps)) {
  const list = steps[p].sort((a, b) => a.k - b.k);
  if (!(p in hl)) row(list[0].file, list[0].l, B, `step ${p}-${list[0].k} の phase ${p} の見出しが SKILL.md にない`);
  list.forEach((x, i) => {
    if (i > 0 && list[i - 1].k === x.k) row(x.file, x.l, A, `step ${p}-${x.k} の見出しが 2 つある`);
    else if (x.k !== (i === 0 ? 1 : list[i - 1].k + 1)) row(x.file, x.l, A, `見出しの step ${p}-${x.k} の前の step が ${i === 0 ? "ない" : `${p}-${list[i - 1].k}`}(SKILL.md と流れ.md を合わせた並び)`);
  });
}
for (const p in hl) if (!steps[p]) row(F, hl[p], A, `phase ${p} が step を持たない`);
const has = (st) => { const [p, k] = st.split("-"); return (steps[p] || []).some((x) => x.k === Number(k)); };

// 流れの表は、SKILL.md か構成.md の「### 流れ」にある。1 列目が phase の番号の数字の行だけを表の行とする。
// 前後の空白を含めた縦線で区切ると、先頭の空の要素が c[0] になり、c[1] が phase の番号、c[3] が step の範囲になる。
const flowTable = (file, ls) => { const out = []; let on = false; ls.forEach((s, i) => { if (s === "### 流れ") { on = true; return; } if (s.startsWith("#")) on = false; if (on && /^\| [0-9]+ \|/.test(s)) { const c = s.split(/ *\| */); out.push({ p: c[1], r: c[3], file, l: i + 1 }); } }); return out; };
const fr = [...flowTable(F, S), ...(L ? flowTable(LAYOUT, L) : [])];
if (!fr.length) row(L ? LAYOUT : F, 1, B, "流れの表の行がない(SKILL.md にも assets/guide/構成.md にもない)");
const ok = {};
for (const x of fr) {
  ok[x.p] = 1;
  const max = Math.max(0, ...(steps[x.p] || []).map((y) => y.k));
  const want = max > 1 ? `${x.p}-1 から ${x.p}-${max}` : `${x.p}-1`;
  if (!(x.p in hl)) row(x.file, x.l, B, `phase ${x.p} の見出しがない`);
  else if (x.r !== want) row(x.file, x.l, B, `流れの表の step は ${x.r}、見出しの step は ${want}`);
}
if (fr.length) for (const p in hl) if (!(p in ok)) row(F, hl[p], B, `phase ${p} の行が流れの表にない`);

// 行き先「→ step <番号>」の番号は、SKILL.md か流れ.md の見出しの step とする。
for (const [file, ls] of files) ls.forEach((s, i) => {
  if (s.startsWith("#")) return;
  for (const m of s.matchAll(/→ ?step ([0-9]+-[0-9]+)/g)) if (!has(m[1])) row(file, i + 1, B, `行き先の step ${m[1]} の見出しが、SKILL.md にも流れ.md にもない`);
});
process.exit(n > 0 ? 1 : 0);
