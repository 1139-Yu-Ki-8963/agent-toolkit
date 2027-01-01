#!/usr/bin/env node
// 目的: 中間成果物の表(SKILL.md の全体像か assets/guide/構成.md の一方の「### 中間成果物」)が、表か「なし」の 1 行を持ち、列「名前」「置き場」「作る step」「消す step」を持ち、作る step と消す step の番号が SKILL.md か assets/手順の進め方/流れ.md の step の見出しにあるかと、一時フォルダを作る step と手順の進め方を持つスキルが、一時フォルダと手順の進め方の値の行を持つかを確かめる。
// 引数: "<SKILL.md のパス>"
// 読むもの: <SKILL.md のパス>、同じフォルダの assets/guide/構成.md と assets/手順の進め方/流れ.md(あるときだけ)
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に 1 件 1 行で出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、ファイルを読めない
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
const F = process.argv[2];
let text;
try { if (process.argv.length !== 3) throw new Error(`引数が 1 個でない(${process.argv.length - 2} 個)`); text = readFileSync(F, "utf8"); } catch (e) { console.error(`${e.code ? `${e.path} を読めない(${e.code})` : e.message}。使い方: node "<SKILL.md があるフォルダ>/scripts/check-intermediate-names.mjs" "<SKILL.md のパス>"`); process.exit(2); }
let n = 0;
const T = "規約集 skill-template-rule の規則「開始時の入力の表と、受け渡す値の書き方と、中間成果物の表」";
const row = (file, l, d) => { console.log(`| この雛形で作るスキルが守ること | ${T} | ${file}:${l} | ${d} |`); n++; };
// 行を、コードブロックの中を空にして返す。
const plain = (body) => { const ls = body.replace(/\r\n/g, "\n").split("\n"); if (ls.at(-1) === "") ls.pop(); let fe = ""; return ls.map((s) => { if (!fe && s.startsWith("```")) { fe = s.match(/^`+/)[0]; return ""; } if (fe) { if (s === fe) fe = ""; return ""; } return s; }); };
const base = dirname(F);
const LAYOUT = join(base, "assets", "guide", "構成.md"), FLOW = join(base, "assets", "手順の進め方", "流れ.md");
const S = plain(text), L = existsSync(LAYOUT) ? plain(readFileSync(LAYOUT, "utf8")) : null, W = existsSync(FLOW) ? plain(readFileSync(FLOW, "utf8")) : null;

// SKILL.md と流れ.md の step の見出しの番号と名前を集める。
const steps = new Map();
for (const ls of [S, W]) if (ls) ls.forEach((s) => { const m = s.match(/^### step ([0-9]+-[0-9]+) (.*)$/); if (m) steps.set(m[1], m[2]); });

// 「### 中間成果物」の章を、見出しの行の番号と、次の見出しまでの行で返す。
const sec = (ls) => { const a = ls.indexOf("### 中間成果物"); if (a === -1) return null; let b = a + 1; while (b < ls.length && !ls[b].startsWith("#")) b++; return { at: a + 1, body: ls.slice(a + 1, b).map((s, i) => ({ s, l: a + 2 + i })) }; };
const inSkill = sec(S), inLayout = L ? sec(L) : null;
if (inSkill && inLayout) row(LAYOUT, inLayout.at, "中間成果物の表が、SKILL.md と構成.md の両方にある(どちらか一方に置く)");
if (!inSkill && !inLayout) { row(L ? LAYOUT : F, 1, "中間成果物の表(「### 中間成果物」)が、SKILL.md にも assets/guide/構成.md にもない"); process.exit(1); }
const [file, sc] = inSkill ? [F, inSkill] : [LAYOUT, inLayout];
const first = sc.body.find((x) => x.s.trim() !== "");
if (!first || (!first.s.startsWith("|") && first.s.trim() !== "なし")) { row(file, sc.at, "「### 中間成果物」の下に、表か「なし」の 1 行がない"); process.exit(1); }
const cells = (s) => s.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
const rows = [];
if (first.s.startsWith("|")) {
  const head = cells(first.s);
  const miss = ["名前", "置き場", "作る step", "消す step"].filter((h) => !head.includes(h));
  if (miss.length) row(file, first.l, `中間成果物の表が列「${miss.join("」「")}」を持たない`);
  for (const x of sc.body) {
    if (x === first || !x.s.startsWith("|")) continue;
    const c = cells(x.s);
    if (/^-+$/.test(c[0] || "")) continue;
    const r = Object.fromEntries(head.map((h, k) => [h, c[k] ?? ""]));
    rows.push({ ...r, l: x.l });
    // 丸括弧の中は補足の文なので、番号を数えない。
    for (const col of ["作る step", "消す step"]) {
      if (!(col in r)) continue;
      const nums = [...r[col].replace(/[(（][^)）]*[)）]/g, "").matchAll(/[0-9]+-[0-9]+/g)].map((m) => m[0]);
      if (!nums.length) row(file, x.l, `「${r["名前"]}」の列「${col}」が step の番号を持たない`);
      for (const st of nums) if (!steps.has(st)) row(file, x.l, `「${r["名前"]}」の列「${col}」の step ${st} の見出しが、SKILL.md にも流れ.md にもない`);
    }
  }
}
// 一時フォルダを作る step を持つスキルは、一時フォルダの行を持ち、手順の進め方を持つスキルは、手順の進め方の値の行を持つ(雛形の「guide の構成の雛形」の中間成果物の表)。
const tmpStep = [...steps].find(([, name]) => name.startsWith("一時フォルダを作る "));
if (tmpStep && !rows.some((r) => r["名前"] === "一時フォルダ")) row(file, first.l, `step ${tmpStep[0]} が一時フォルダを作るのに、中間成果物の表に「一時フォルダ」の行がない`);
if (W && !rows.some((r) => (r["置き場"] || "").includes("手順の進め方の値.json"))) row(file, first.l, "assets/手順の進め方/流れ.md があるのに、中間成果物の表に、置き場が `<一時フォルダのパス>/手順の進め方の値.json` の「手順の進め方の値」の行がない");
process.exit(n > 0 ? 1 : 0);
