#!/usr/bin/env node
// 目的: 判定者への指示文の空欄を、候補の JSON の値で埋め、返す書式を後ろに付けて書く
// 引数: <一時フォルダのパス>
// 読むもの: 一時フォルダの duplicate-sections.json と similar-skills.json、references/判定者への指示文.md
// 書くもの: <一時フォルダのパス>/判定者への指示文.md
// 終了コード: 0 は書いた。10 は、仕分ける候補が 0 件。2 は中止(引数の誤りか、読めないか、書けない)
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join, dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
const A = process.argv.slice(2), DIR = A[0] || "", REF = join(dirname(fileURLToPath(import.meta.url)), "..", "references", "判定者への指示文.md");
if (A.length !== 1 || !existsSync(DIR) || !statSync(DIR).isDirectory()) { console.error("理由: 引数の数が違うか、渡したパスにファイルがない。渡し方: node scripts/make-judge-prompt.mjs <一時フォルダのパス>\nユーザーが次にすること: 依頼のパスを確かめてから、もう一度実行する。"); process.exit(2); }
const slash = p => resolve(p).split(sep).join("/"), dup = slash(join(DIR, "duplicate-sections.json")), sim = slash(join(DIR, "similar-skills.json"));
let C, K, L;
try { C = JSON.parse(readFileSync(dup, "utf8")); K = JSON.parse(readFileSync(sim, "utf8")); L = readFileSync(REF, "utf8").split(/\r?\n/); if (!C.target || !K.catalog) throw new Error("target か catalog を持たない"); } catch (e) { console.error(`理由: 候補の JSON か指示文のリファレンスを読めない: ${e.message}。\nユーザーが次にすること: スキルを入れ直してから、もう一度実行する。`); process.exit(2); }
if (!C.pairs?.length && !K.skills?.length) process.exit(10);
const h = L.findIndex(s => s.trim() === "### 指示文"), o = L.findIndex((s, i) => i > h && /^```text\s*$/.test(s)), c = L.findIndex((s, i) => i > o && /^```\s*$/.test(s));
const V = { "<調べるスキルのフォルダ>": slash(C.target), "<比べるスキルの置き場>": slash(K.catalog), "<重複の候補の JSON のパス>": dup, "<似たスキルの JSON のパス>": sim }, body = h < 0 || o < 0 || c < 0 ? "" : L.slice(o + 1, c).join("\n");
if (!body || Object.keys(V).some(k => !body.includes(k))) { console.error("理由: 指示文のリファレンスの「指示文」のコードブロックが、4 つの空欄を持たない。\nユーザーが次にすること: スキルを入れ直してから、もう一度実行する。"); process.exit(2); }
const f = L.findIndex(s => s.trim() === "### サブエージェントが返す書式"), e = L.findIndex((s, i) => i > f && s.startsWith("返り値の文が")), fmt = f < 0 || e < 0 ? "" : L.slice(f + 1, e).join("\n").trim();
if (!fmt.includes("```json")) { console.error("理由: 指示文のリファレンスの「サブエージェントが返す書式」の節が、json のコードブロックを持たない。\nユーザーが次にすること: スキルを入れ直してから、もう一度実行する。"); process.exit(2); }
try { writeFileSync(join(DIR, "判定者への指示文.md"), Object.entries(V).reduce((t, [k, v]) => t.split(k).join(v), body) + "\n\nサブエージェントが返す書式:\n\n" + fmt + "\n"); } catch (e) { console.error(`理由: 判定者への指示文.md を書けない: ${e.message}。\nユーザーが次にすること: 一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。`); process.exit(2); }
process.exitCode = 0;
