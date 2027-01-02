#!/usr/bin/env node
// 目的: inspect-skill.mjs が、決まりに合わないスキルで 1 と、日時・ハッシュ値・安全性と品質の合否を持つ JSON を出し、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて成功。1 は失敗がある
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "inspect-skill.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-inspect-skill-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let fail = 0;
const run = (args, more = {}) => { const r = spawnSync(process.execPath, [S, ...args], { encoding: "utf8", env: { ...process.env, SKILL_DB_TOOL: TOOL, ...more } }); let j = null; try { j = JSON.parse(r.stdout); } catch { j = null; } return { code: r.status, j }; };
const t = (name, cond) => { console.log(`${cond ? "成功" : "失敗"}: ${name}`); if (!cond) fail = 1; };
// 登録のコマンドの代わり。標準出力の 1 行で、断られたことと理由を伝える
const TOOL = join(D, "register-db.mjs");
writeFileSync(TOOL, `console.log(process.env.DB_OK ? "登録できた: x" : ["断られた: x", "  決まり | x | SKILL.md の形が違う"].join(String.fromCharCode(10))); process.exitCode = process.env.DB_OK ? 0 : 1;`);
mkdirSync(join(D, "x"));
writeFileSync(join(D, "x", "SKILL.md"), `# 見本\n\n見えない文字を持つ: ${String.fromCodePoint(0x202e)}\n`);
const r = run([join(D, "x")]);
t("決まりに合わないスキルは、終了コード 1", r.code === 1);
t("日時と中身のハッシュ値を持つ", !!r.j && /^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}$/.test(r.j.datetime) && /^[0-9a-f]{12}$/.test(r.j.content_hash));
t("安全性と品質が、それぞれ不合格になる", !!r.j && r.j.safety.pass === false && r.j.quality.pass === false);
t("安全性は 1 件、品質は 4 件の検査を持つ", !!r.j && r.j.safety.checks.length === 1 && r.j.quality.checks.length === 4);
t("2 回流しても、合否と指摘が同じ", JSON.stringify(run([join(D, "x")]).j?.safety) === JSON.stringify(r.j?.safety));
const at = (x) => x.j?.quality.checks.find((c) => c.script === "check-in-db");
t("DB が断った理由を、品質の指摘にする", at(r)?.pass === false && at(r).messages.join() === "決まり | x | SKILL.md の形が違う");
t("DB に登録できたときは、その検査が合格になる", at(run([join(D, "x")], { DB_OK: "1" }))?.pass === true);
t("登録のコマンドがないときは、合格にしない", at(run([join(D, "x")], { SKILL_DB_TOOL: join(D, "ない.mjs") }))?.exit === 2);
// リンクで置いたスキルは、リンクの先へたどると、隣の 共通 が見えなくなる。登録のコマンドには、リンクのままのパスを渡す
symlinkSync(join(D, "x"), join(D, "リンク"));
writeFileSync(join(D, "パスを残す.mjs"), `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(join(D, "渡されたパス.txt"))}, process.argv[2]); console.log("登録できた: x");`);
run([join(D, "リンク")], { SKILL_DB_TOOL: join(D, "パスを残す.mjs") });
t("リンクで置いたスキルは、リンクのままのパスで登録する", readFileSync(join(D, "渡されたパス.txt"), "utf8") === join(D, "リンク"));
t("引数がないときは、終了コード 2", run([]).code === 2);
process.exit(fail);
