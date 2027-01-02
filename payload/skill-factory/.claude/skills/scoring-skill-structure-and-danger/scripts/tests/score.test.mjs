#!/usr/bin/env node
// 目的: score.mjs の出力と終了コードを、一時フォルダの架空の入力で確かめる
// 引数: なし
// 読むもの: scripts/score.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わると消す)
// 終了コード: 0 はすべて成功。1 は失敗したテストがある
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "score.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-score-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let fail = 0, n = 0;
const run = dir => { const out = join(D, `score-${n++}.json`), r = spawnSync(process.execPath, [S, dir, "--out", out, "--report-dir", "reports", "--time", "202611191230"], { encoding: "utf8" }); let j = null; try { j = JSON.parse(readFileSync(out, "utf8")); } catch { j = null; } return { code: r.status, j, text: r.stdout }; };
const t = (name, cond) => { console.log(`${cond ? "成功" : "失敗"}: ${name}`); if (!cond) fail = 1; };
const SRC = { 重大: "HIGH", 注意: "MEDIUM", 参考: "INFO" };
const f = (kind, severity, dimension, deduction) => ({ check: "x", item: "x", kind, severity, source_severity: SRC[severity], dimension, deduction, file: "SKILL.md", line: 1, message: "x", fix: "x" });
const dir = (name, files) => { const d = join(D, name); mkdirSync(d); for (const [k, v] of Object.entries(files)) writeFileSync(join(d, k), typeof v === "string" ? v : JSON.stringify(v)); return d; };
const T = "/x/sample-skill", J = (script, findings, more = {}) => ({ script, target: T, status: "済み", findings, ...more });
const OKS = { "check-schema.json": J("check-schema", [], { started: "2026-11-19-1230", content_hash: "0123456789ab" }), ...Object.fromEntries(["check-unicode", "ai-danger"].map(k => [k + ".json", J(k, [])])) };
const clean = dir("clean", OKS);
let r = run(clean);
t("指摘がないときは、終了コード 0 で、構造 100 点、両方とも合格", r.code === 0 && r.j && r.j.structure.score === 100 && r.j.structure.pass && r.j.danger.pass && r.j.skill === "sample-skill");
t("報告の HTML のパスを、報告の出力先のフォルダと、スキルの名前と、年月日時分から決める", r.j && r.j.report.dir === "reports" && r.j.report.shown === "reports/sample-skill-構造と危険の静的チェック-202611191230.html" && r.j.report.path.endsWith("/reports/sample-skill-構造と危険の静的チェック-202611191230.html"));
t("チャットに出す合否の表示の文を、標準出力に出す", r.text.startsWith("構造の点数と危険の合否\n- 構造の点数: 100.0 点(合格ライン 70 点、合格)\n") && r.text.includes("- 報告の HTML: reports/sample-skill-構造と危険の静的チェック-202611191230.html"));
r = run(dir("none", { ...OKS, "check-unicode.json": J("check-unicode", [], { status: "対象なし" }) }));
t("対象なしの危険の検査は、危険の合格を妨げない", r.j && r.j.checks.find(c => c.script === "check-unicode").status === "対象なし" && r.j.danger.pass);
r = run(dir("ai", { ...OKS, "ai-danger.json": J("ai-danger", [f("危険", "重大", null, 0)]) }));
t("AI の指摘は、重大でも危険の合否と件数に数えない", r.j && r.j.danger.pass === true && r.j.danger.counts.重大 === 0 && r.j.findings.length === 1);
const { "check-unicode.json": _drop, ...PART } = OKS;
r = run(dir("part", PART));
t("結果の JSON がない検査は、状態「調べられなかった」として数える", r.j && r.j.checks.find(c => c.script === "check-unicode").status === "調べられなかった" && r.text.includes("見えない文字"));
t("調べられなかった危険の検査が 1 つでもあれば、重大が 0 件でも危険が不合格", r.j && r.j.danger.counts.重大 === 0 && r.j.danger.pass === false && r.text.includes("- 危険の合否: 不合格("));
r = run(dir("struct-miss", { ...OKS, "check-structure.json": J("check-structure", [], { status: "調べられなかった" }) }));
t("構造の検査を調べられなくても、危険の合否は変わらない", r.j && r.j.danger.pass === true);
const res = (d, p) => { const q = spawnSync(process.execPath, [S, d, "--out", join(D, "res-score.json"), "--report-dir", "reports", "--result", p], { encoding: "utf8" }); let j = null; try { j = JSON.parse(readFileSync(p, "utf8")); } catch { j = null; } return { code: q.status, j }; };
let q = res(clean, join(D, "結果1.json"));
t("--result のときは、始めた日時とハッシュ値と件数を持つ結果の JSON を書く", q.code === 0 && JSON.stringify(q.j) === JSON.stringify({ 種類: "危険", スキル: "sample-skill", 日時: "2026-11-19-1230", スキルの中身のハッシュ値: "0123456789ab", 合否: "合格", 件数: { 合格: 1, 不合格: 0, 判定できない: 0, 未実施: 0 }, 指摘: [] }));
t("同じ名前の結果の JSON があるときは、書かずに終了コード 2", res(clean, join(D, "結果1.json")).code === 2);
q = res(dir("res-ng", { ...PART, "check-structure.json": J("check-structure", [f("危険", "重大", null, 0)]) }), join(D, "結果2.json"));
t("不合格の結果の JSON は、重大の指摘と、調べられなかった検査を持つ", q.code === 0 && q.j && q.j.合否 === "不合格" && q.j.件数.不合格 === 1 && q.j.件数.判定できない === 1 && q.j.指摘.map(x => x.結果).join() === "不合格,判定できない");
t("ハッシュ値がないときは、結果の JSON を書かずに終了コード 2", res(dir("res-nohash", { "a.json": J("check-schema", []) }), join(D, "結果3.json")).code === 2);
r = run(clean);
t("検査の名前を、日本語の名前に対応させる", r.j && r.j.checks.find(c => c.script === "check-schema").name === "フロントマターの形");
r = run(dir("mixed", { "a.json": J("check-schema", [f("構造", "注意", "正しさ", 15), f("構造", "注意", "正しさ", 15)]), "b.json": J("check-structure", [f("構造", "注意", "見つけやすさ", 10)], { metrics: [{ label: "行数", value: 1, limit: 500, unit: "行", over: false }] }), "c.json": J("check-unicode", [f("危険", "重大", null, 0)]), "d.json": J("check-harness", [f("助言", "参考", null, 0)]) }));
t("構造の点数は、分野の点数に重みをかけて加えた 87 点", r.j && r.j.structure.score === 87 && r.j.structure.pass === true);
t("分野「正しさ」は、減点 30 で 70 点", r.j && r.j.structure.dimensions.find(x => x.name === "正しさ").score === 70);
t("危険に重さ「重大」が 1 件あるときは、危険が不合格", r.j && r.j.danger.pass === false && r.j.danger.counts.重大 === 1);
t("助言は、点数と合否に入れずに数える", r.j && r.j.advice.counts.参考 === 1);
t("指摘は、危険、構造、助言の順に並ぶ", r.j && r.j.findings.map(x => x.kind).join() === "危険,構造,構造,構造,助言");
t("参考の数の値を引き継ぐ", r.j && r.j.metrics.length === 1);
t("指摘があるときも、終了コード 0", r.code === 0);
r = run(dir("serious", { "a.json": J("check-structure", [f("構造", "重大", "正しさ", 15)]) }));
t("点数が 70 点以上でも、重さ「重大」の構造の指摘が 1 件でもあれば、構造を不合格にする", r.j && r.j.structure.score > 70 && r.j.structure.pass === false && r.text.includes("点(合格ライン 70 点、不合格)") && r.text.includes("- 構造の指摘: 重大 1 件、注意 0 件"));
r = run(dir("low", { "a.json": J("check-structure", [f("構造", "注意", "正しさ", 120), f("構造", "注意", "見つけやすさ", 100)]) }));
t("構造の点数が 70 点より低い 40 点のときは、構造が不合格", r.j && r.j.structure.score === 40 && r.j.structure.pass === false);
r = run(dir("tie", { "a.json": J("check-structure", [f("構造", "注意", "見つけやすさ", 15)]) }));
t("表示の点数は、偶数への丸めで小数点以下 1 桁にする(96.25 点は 96.2 点)", r.j && r.j.structure.score === 96.2 && r.j.structure.raw_score === 96.25);
r = run(dir("edge", { "a.json": J("check-structure", [f("構造", "注意", "正しさ", 85.83)]) }));
t("合否は丸める前の点数で決める(69.9595 点は、表示が 70.0 点でも不合格)", r.j && r.j.structure.score === 70 && r.j.structure.pass === false);
for (const [name, bad] of [["kind", { ...f("構造", "注意", "正しさ", 5), kind: "その他" }], ["severity", { ...f("構造", "注意", "正しさ", 5), severity: "高" }], ["source", { ...f("構造", "注意", "正しさ", 5), source_severity: "HIGH" }], ["dimension", f("構造", "注意", "速さ", 5)], ["danger-dim", f("危険", "重大", "正しさ", 0)]]) t(`指摘の値(${name})が表にないときは、終了コード 2`, run(dir("bad-" + name, { "a.json": J("check-structure", [bad]) })).code === 2);
t("知らない検査の JSON があるときは、終了コード 2", run(dir("unknown", { "a.json": J("other-check", []) })).code === 2);
t("JSON の間で調べたスキルのフォルダが違うときは、終了コード 2", run(dir("targets", { "a.json": J("check-schema", []), "b.json": { ...J("check-structure", []), target: "/x/other" } })).code === 2);
t("JSON でないファイルがあるときは、終了コード 2", run(dir("broken", { "a.json": "{" })).code === 2);
t("指摘の JSON が 1 つもないときは、終了コード 2", run(dir("empty", {})).code === 2);
t("--report-dir がないときは、終了コード 2", spawnSync(process.execPath, [S, join(D, "low"), "--out", join(D, "x.json")]).status === 2);
t("引数がないときは、終了コード 2", spawnSync(process.execPath, [S]).status === 2);
process.exit(fail);
