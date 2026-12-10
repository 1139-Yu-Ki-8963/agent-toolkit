#!/usr/bin/env node
// 目的: 雛形の「全スキル共通の決まり」「全スキル共通のスクリプト」「全スキル共通のスクリプトのテスト」の章のコードブロックの中身と、対象のスキルの 3 つの写しを 1 行ずつ比べ、違う写しごとに、最初に違う行の番号を出す。
// 引数: "<雛形のパス>" "<対象のスキルのフォルダ>"
// 読むもの: <雛形のパス>、<対象のスキルのフォルダ> の references/全スキル共通の決まり.md、scripts/check-final-outputs.mjs、scripts/tests/check-final-outputs.test.mjs
// 書くもの: なし(違う写しとない写しを、雛形の照合の表の行の形で標準出力に出す)
// 終了コード: 0 は 3 つとも同じ。1 は違うかない写しがある。2 は引数の誤りか、雛形を読めないか、雛形の章かコードブロックがない
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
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
process.exit(n ? 1 : 0);
