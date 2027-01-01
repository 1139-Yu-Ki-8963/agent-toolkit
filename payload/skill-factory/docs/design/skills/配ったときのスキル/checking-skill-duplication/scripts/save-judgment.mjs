#!/usr/bin/env node
// 目的: 判定者の返り値の文から json のコードブロックを取り出して形を確かめ、判定の JSON に書く。形と違う返り値は、理由を持つ JSON にする
// 引数: <一時フォルダのパス>
// 読むもの: 一時フォルダの judge-1.txt と judge-2.txt
// 書くもの: 一時フォルダの judge-1.json と judge-2.json
// 終了コード: 0 は書いた(形と違う返り値があるときも 0)。2 は中止(引数の誤りか、読めないか、書けない)
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
const A = process.argv.slice(2), DIR = A[0] || "";
if (A.length !== 1 || !existsSync(DIR) || !statSync(DIR).isDirectory()) { console.error("理由: 引数の数が違うか、渡したパスにファイルがない。渡し方: node scripts/save-judgment.mjs <一時フォルダのパス>\nユーザーが次にすること: 依頼のパスを確かめてから、もう一度実行する。"); process.exit(2); }
const item = x => x && typeof x === "object" && !Array.isArray(x) && ["id", "category", "reason"].every(k => typeof x[k] === "string"), list = a => Array.isArray(a) && a.every(item);
const parse = t => { const m = [...t.matchAll(/^[ \t]*```json[ \t]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*\r?$/gm)]; if (m.length !== 1) return { error: m.length ? "json のコードブロックが 2 つ以上ある" : "json のコードブロックがない" }; let j; try { j = JSON.parse(m[0][1]); } catch (e) { return { error: `json のコードブロックを JSON として読めない(${e.message})` }; } if (!j || typeof j !== "object" || !list(j.sections) || !list(j.skills)) return { error: "sections と skills が、id、category、reason の文字列を持つ項目の配列でない" }; const pick = a => a.map(({ id, category, reason }) => ({ id, category, reason })); return { sections: pick(j.sections), skills: pick(j.skills) }; };
for (const n of [1, 2]) { let r; try { r = parse(readFileSync(join(DIR, `judge-${n}.txt`), "utf8")); writeFileSync(join(DIR, `judge-${n}.json`), JSON.stringify(r, null, 2) + "\n"); } catch (e) { console.error(`理由: judge-${n}.txt を読めないか、judge-${n}.json を書けない: ${e.message}。\nユーザーが次にすること: 一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。`); process.exit(2); } console.log(`judge-${n}.json: ${r.error ? `形と違う(${r.error})` : "形のとおり"}`); }
process.exitCode = 0;
