#!/usr/bin/env node
// 目的: make-judge-prompt.mjs の出力と終了コードを、一時フォルダの架空の入力で確かめる
// 引数: なし
// 読むもの: scripts/make-judge-prompt.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わると消す)
// 終了コード: 0 はすべて成功。1 は失敗したテストがある
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "make-judge-prompt.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-make-judge-prompt-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let fail = 0;
const t = (name, cond) => { console.log(`${cond ? "成功" : "失敗"}: ${name}`); if (!cond) fail = 1; };
const run = args => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const w = join(D, "work"); mkdirSync(w);
writeFileSync(join(w, "duplicate-sections.json"), JSON.stringify({ target: "/x/sample-skill", pairs: [{ id: "組1" }] }));
writeFileSync(join(w, "similar-skills.json"), JSON.stringify({ catalog: "/x", skills: [] }));
let r = run([w]);
const sent = readFileSync(join(w, "判定者への指示文.md"), "utf8");
const p = D.split("\\").join("/") + "/work";
t("指示文のコードブロックの 4 つの空欄を埋めて、判定者への指示文.md に書く", r.status === 0 && sent.includes("調べるスキルのフォルダ: /x/sample-skill\n") && sent.includes("比べるスキルの置き場: /x\n") && sent.includes(`重複の候補の JSON: ${p}/duplicate-sections.json\n`) && sent.includes(`似たスキルの JSON: ${p}/similar-skills.json\n`));
t("空欄の山かっこと、コードブロックの区切りの行を残さない", !/<[^>]*(フォルダ|置き場|パス)>/.test(sent) && !sent.includes("```text"));
t("指示文の始まりの文と、指示文の終わりの文を持つ", sent.startsWith("この指示文を受け取った AI は、スキルの重複の判定者です。") && sent.includes("理由は、日本語の 1 文で書いてください。\n"));
t("指示文の後ろに、返す書式の見出しと、キー sections と skills を持つ json のコードブロックを付ける", sent.includes("サブエージェントが返す書式:\n") && sent.includes("```json") && sent.includes('"sections"') && sent.includes('"skills"') && sent.includes('"category"') && !sent.includes("返り値の文が"));
const z = join(D, "zero"); mkdirSync(z);
writeFileSync(join(z, "duplicate-sections.json"), JSON.stringify({ target: "/x/s", pairs: [] }));
writeFileSync(join(z, "similar-skills.json"), JSON.stringify({ catalog: "/x", skills: [] }));
t("仕分ける候補が 0 件のときは、書かずに終了コード 10", run([z]).status === 10 && !existsSync(join(z, "判定者への指示文.md")));
const n = join(D, "nojson"); mkdirSync(n);
t("候補の JSON がないフォルダは、終了コード 2", run([n]).status === 2);
t("引数がないときは、終了コード 2", run([]).status === 2);
process.exit(fail);
