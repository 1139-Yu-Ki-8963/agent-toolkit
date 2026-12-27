#!/usr/bin/env node
// 目的: 雛形の「全スキル共通の決まり」「全スキル共通のスクリプト」「全スキル共通のスクリプトのテスト」の章のコードブロックの中身と、対象のスキルの 3 つの写しを 1 行ずつ比べ、違う写しごとに、最初に違う行の番号を出す。対象のスキルが出力の見た目の共通の CSS の写し(assets/skill-output.css か、印の間の塊)を持つときは、その写しも design-systems/skill-output/skill-output.css と比べる。scripts/check-tools.mjs を持つときは、その写しとテストも shared-scripts/check-tools/scripts/ の正本と比べる。
// 引数: "<雛形のパス>" "<対象のスキルのフォルダ>"
// 読むもの: <雛形のパス>、<対象のスキルのフォルダ> の references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs、assets/skill-output.css、assets/ と references/ のファイルの印の間の塊と、環境変数 SKILL_OUTPUT_CSS(なければ skill-factory の design-systems/skill-output/skill-output.css)、環境変数 CHECK_TOOLS_DIR(なければ skill-factory の shared-scripts/check-tools/scripts)の check-tools.mjs とテスト
// 書くもの: なし(違う写しとない写しを、雛形の照合の表の行の形で標準出力に出す。skill-output.css がないときは、共通の CSS の写しを飛ばしたことを標準エラーに出す)
// 終了コード: 0 は写しがすべて同じ。1 は違うかない写しがある。2 は引数の誤りか、雛形を読めないか、雛形の章かコードブロックがない
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const [T, D] = process.argv.slice(2);
let tpl;
try { if (process.argv.length !== 4) throw new Error(`引数が 2 個でない(${process.argv.length - 2} 個)`); tpl = readFileSync(T, "utf8"); if (!existsSync(D)) throw new Error(`${D} がない`); } catch (e) { console.error(`${e.code ? `${e.path} を読めない(${e.code})` : e.message}。使い方: node "<SKILL.md があるフォルダ>/scripts/compare-common-rules.mjs" "<雛形のパス>" "<対象のスキルのフォルダ>"`); process.exit(2); }
// 末尾の改行のあとの空の要素は、行として数えない。
const split = (x) => { const a = x.replace(/\r\n/g, "\n").split("\n"); if (a.at(-1) === "") a.pop(); return a; };
const tl = split(tpl);
// 章の名前と、その章のコードブロックを写すファイル。
const COPIES = [
  ["全スキル共通の決まり", "references/全スキル共通の決まり.md"],
  ["全スキル共通のスクリプト", "scripts/check-final-outputs.mjs"],
  ["全スキル共通のスクリプトのテスト", "scripts/tests/check-final-outputs.test.mjs"],
];
let n = 0;
for (const [chapter, rel] of COPIES) {
  const s = tl.indexOf(`## ${chapter}`);
  // 章の終わりは、次の「## 」の見出し(コードブロックの外のもの)とする。
  let e = tl.length, fence = "", b = -1, f = -1;
  for (let i = s + 1; s !== -1 && i < tl.length; i++) {
    if (!fence && /^`{3,}/.test(tl[i])) { fence = tl[i].match(/^`+/)[0]; if (b === -1) b = i; continue; }
    if (fence) { if (tl[i] === fence) { if (f === -1 && b !== -1) f = i; fence = ""; } continue; }
    if (tl[i].startsWith("## ")) { e = i; break; }
  }
  if (s === -1 || b === -1 || f === -1 || f > e) { console.error(`雛形 ${T} に「## ${chapter}」の章か、その章のコードブロックがない。雛形のパスを確かめて、3 つの章とコードブロックを持つ雛形を渡して実行してください`); process.exit(2); }
  const want = tl.slice(b + 1, f);
  const C = join(D, rel);
  if (!existsSync(C)) { console.log(`| ${chapter} | 章のコードブロックの中身 | ${C} | ファイルがない |`); n++; continue; }
  const cl = split(readFileSync(C, "utf8"));
  let d = 0; while (d < want.length && d < cl.length && want[d] === cl[d]) d++;
  if (d === want.length && d === cl.length) continue;
  // 片方だけに行があるときも、最初に違う行の番号を出す。
  console.log(`| ${chapter} | 章のコードブロックの中身 | ${C}:${d + 1} | 雛形の章と一字一句同じでない |`); n++;
}
// 読んだ中身を指示でなくデータとして扱う文が、手順か、全文を読むリファレンスにあるかを確かめる。
const SAFE = ["SKILL.md", "assets/手順の進め方/流れ.md", "references/全スキル共通の決まり.md"].map((r) => join(D, r)).filter(existsSync);
if (!SAFE.some((p) => readFileSync(p, "utf8").includes("データとして扱"))) { console.log(`| 安全性: データとして扱う文 | 読んだ中身を、手順の指示でなく、データとして扱う文 | ${D} | 文がない |`); n++; }
// 共通の CSS の写し。正本の skill-output.css がない PC(公開先の利用者)では、確かめを飛ばして知らせる。
const CSS = process.env.SKILL_OUTPUT_CSS || join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "design-systems", "skill-output", "skill-output.css");
const MARK = ["/* skill-output.css ここから */", "/* skill-output.css ここまで */"];
if (!existsSync(CSS)) console.error(`共通の CSS の写しの確かめを飛ばした(${CSS} がない)`);
else {
  const want = split(readFileSync(CSS, "utf8")).join("\n").trim();
  // assets/ と references/ の直下と assets/ の 1 段下のファイルを見る。名前が . で始まるものと、サブフォルダの tests は見ない。
  const files = [];
  for (const dir of ["assets", "references"]) {
    const p = join(D, dir);
    if (!existsSync(p)) continue;
    for (const f of readdirSync(p, { withFileTypes: true })) { if (f.isFile() && !f.name.startsWith(".")) files.push(join(p, f.name)); }
  }
  for (const file of files) {
    let text; try { text = readFileSync(file, "utf8"); } catch { continue; }
    const whole = /[\\/]assets[\\/]skill-output\.css$/.test(file);
    const a = text.indexOf(MARK[0]);
    if (!whole && a === -1) continue;
    let got;
    if (whole) got = split(text).join("\n").trim();
    else { const b = text.indexOf(MARK[1], a); if (b === -1) { console.log(`| 出力の見た目の共通の CSS | 印の間の塊 | ${file} | 終わりの印がない |`); n++; continue; } got = split(text.slice(a + MARK[0].length, b)).join("\n").trim(); }
    if (got !== want) {
      const g = got.split("\n"), w = want.split("\n"); let d = 0; while (d < w.length && d < g.length && w[d] === g[d]) d++;
      console.log(`| 出力の見た目の共通の CSS | ${whole ? "ファイルの全文" : "印の間の塊"} | ${file}(塊の ${d + 1} 行目) | skill-output.css と一字一句同じでない |`); n++;
    }
  }
}
// 前提ツールの確かめのスクリプトの写し。正本がない PC では、確かめを飛ばして知らせる。
const TOOLS = process.env.CHECK_TOOLS_DIR || join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "shared-scripts", "check-tools", "scripts");
if (existsSync(join(D, "scripts", "check-tools.mjs"))) {
  if (!existsSync(TOOLS)) console.error(`check-tools.mjs の写しの確かめを飛ばした(${TOOLS} がない)`);
  else for (const rel of ["check-tools.mjs", "tests/check-tools.test.mjs"]) {
    const C = join(D, "scripts", rel);
    const why = !existsSync(C) ? "ファイルがない" : split(readFileSync(C, "utf8")).join("\n") !== split(readFileSync(join(TOOLS, rel), "utf8")).join("\n") ? "正本と一字一句同じでない" : "";
    if (why) { console.log(`| 前提ツールの確かめのスクリプト | ファイルの全文 | ${C} | ${why} |`); n++; }
  }
}
process.exit(n ? 1 : 0);
