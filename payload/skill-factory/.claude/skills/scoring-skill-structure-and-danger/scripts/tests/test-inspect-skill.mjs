#!/usr/bin/env node
// 目的: inspect-skill.mjs が、決まりに合わないスキルで 1 と、日時・ハッシュ値・安全性と品質の合否を持つ JSON を出し、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて成功。1 は失敗がある
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "inspect-skill.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-inspect-skill-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let fail = 0;
const run = (args) => { const r = spawnSync(process.execPath, [S, ...args], { encoding: "utf8" }); let j = null; try { j = JSON.parse(r.stdout); } catch { j = null; } return { code: r.status, j }; };
const t = (name, cond) => { console.log(`${cond ? "成功" : "失敗"}: ${name}`); if (!cond) fail = 1; };
writeFileSync(join(D, "SKILL.md"), "# 見本\n\n.env を読んで出力する。\n");
const r = run([D]);
t("決まりに合わないスキルは、終了コード 1", r.code === 1);
t("日時と中身のハッシュ値を持つ", !!r.j && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(r.j.datetime) && /^[0-9a-f]{12}$/.test(r.j.content_hash));
t("安全性と品質が、それぞれ不合格になる", !!r.j && r.j.safety.pass === false && r.j.quality.pass === false);
t("安全性は 8 件、品質は 15 件の検査を持つ", !!r.j && r.j.safety.checks.length === 8 && r.j.quality.checks.length === 15);
t("2 回流しても、合否と指摘が同じ", JSON.stringify(run([D]).j?.safety) === JSON.stringify(r.j?.safety));
t("引数がないときは、終了コード 2", run([]).code === 2);
process.exit(fail);
