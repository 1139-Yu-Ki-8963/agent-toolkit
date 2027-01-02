#!/usr/bin/env node
// 目的: merge-judgments.mjs の出力と終了コードを、一時フォルダの架空の入力で確かめる
// 引数: なし
// 読むもの: scripts/merge-judgments.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わると消す)
// 終了コード: 0 はすべて成功。1 は失敗したテストがある
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "merge-judgments.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-merge-judgments-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let fail = 0;
const t = (name, cond) => { console.log(`${cond ? "成功" : "失敗"}: ${name}`); if (!cond) fail = 1; };
const sec = (id, sim) => ({ id, similarity: sim, a: { file: "SKILL.md", line: 10, heading: "手順 A" }, b: { file: "references/x.md", line: 3, heading: "手順 B" } });
const case_ = (name, pairs, skills, j1, j2, st = "済み") => { const d = join(D, name); mkdirSync(d); writeFileSync(join(d, "duplicate-sections.json"), JSON.stringify({ target: "/x/sample-skill", status: st, over_limit: st === "済み" ? 0 : 3, pairs })); writeFileSync(join(d, "similar-skills.json"), JSON.stringify({ catalog: "/x", status: "済み", over_limit: 0, skills })); if (j1) writeFileSync(join(d, "judge-1.json"), JSON.stringify(j1)); if (j2) writeFileSync(join(d, "judge-2.json"), JSON.stringify(j2)); return d; };
let n = 0;
const run = (args, opt = ["--report-dir", "reports", "--time", "202611191230"]) => { const out = join(D, `result-${n++}.json`), r = spawnSync(process.execPath, [S, ...args, "--out", out, ...opt], { encoding: "utf8" }); let j = null; try { j = JSON.parse(readFileSync(out, "utf8")); } catch { j = null; } return { code: r.status, j, out: r.stdout, file: out }; };
const raw = args => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" }).status;
const sk = (n, id) => ({ id, name: n, folder: "/x/" + n, description: "d", similarity: 0.2 });
let r = run([case_("none", [], [], null, null)]);
t("候補がなく判定者の JSON もないときは、合格で終了コード 0", r.code === 0 && r.j && r.j.verdict === "合格" && r.j.skill === "sample-skill");
r = run([case_("both", [sec("組1", 1)], [sk("a", "スキル1")], { sections: [{ id: "組1", category: "重複", reason: "同じ" }], skills: [{ id: "スキル1", category: "役目が同じ", reason: "同じ" }] }, { sections: [{ id: "組1", category: "重複", reason: "同じ" }], skills: [{ id: "スキル1", category: "役目が同じ", reason: "同じ" }] })]);
t("2 人とも「重複」と「役目が同じ」なら、重大が 2 件で不合格、終了コード 0", r.code === 0 && r.j.verdict === "不合格" && r.j.counts.重大 === 2);
r = run([case_("split", [sec("組1", 0.8), sec("組2", 0.7)], [sk("a", "スキル1"), sk("b", "スキル2")], { sections: [{ id: "組1", category: "重複" }, { id: "組2", category: "型が求める繰り返し" }], skills: [{ id: "スキル1", category: "役目が一部重なる" }, { id: "スキル2", category: "別の役目" }] }, { sections: [{ id: "組1", category: "意図した詳しい説明" }, { id: "組2", category: "型が求める繰り返し" }], skills: [{ id: "スキル1", category: "別の役目" }, { id: "スキル2", category: "別の役目" }] })]);
t("意見が分かれた重複と、一部重なるスキルは注意で、重大がなければ合格", r.j.verdict === "合格" && r.j.counts.重大 === 0 && r.j.counts.注意 === 2 && r.j.findings.every(f => f.item !== "組2" && f.item !== "b"));
r = run([case_("missing", [sec("組1", 0.9)], [], { sections: [{ id: "組1", category: "重複" }], skills: [] }, null)]);
t("判定者の判定が欠けた候補は、判定がない候補にし、調べきれなかったとする", r.j.verdict === "調べきれなかった" && r.j.unjudged.includes("組1") && r.j.checks[0].status === "調べきれなかった");
r = run([case_("bad", [sec("組1", 0.9)], [], { sections: [{ id: "組1", category: "似ている" }], skills: [] }, { sections: [{ id: "組1", category: "重複" }], skills: [] })]);
t("区分にない判定は、判定がないものとして扱う", r.j.verdict === "調べきれなかった" && r.j.unjudged.includes("組1"));
r = run([case_("over", [], [], null, null, "調べきれなかった")]);
t("候補が上限を超えた検査があれば、調べきれなかったとする", r.j.verdict === "調べきれなかった");
r = run([case_("samename", [], [sk("dup", "スキル1"), sk("dup", "スキル2")], { sections: [], skills: [{ id: "スキル1", category: "役目が同じ" }, { id: "スキル2", category: "別の役目" }] }, { sections: [], skills: [{ id: "スキル1", category: "役目が同じ" }, { id: "スキル2", category: "別の役目" }] })]);
t("name が同じスキルが 2 本あっても、判定を番号で結び、別々に判定する", r.j.counts.重大 === 1 && r.j.findings.length === 1);
r = run([case_("twice", [], [sk("a", "スキル1")], { sections: [], skills: [{ id: "スキル1", category: "別の役目" }, { id: "スキル1", category: "役目が同じ" }] }, { sections: [], skills: [{ id: "スキル1", category: "役目が同じ" }] })]);
t("1 人が同じ候補に 2 件の判定を返したら、判定がない候補にし、調べきれなかったとする", r.j.verdict === "調べきれなかった" && r.j.unjudged.length === 1);
const wj = (name, j1, j2) => { const d = case_(name, [sec("組1", 0.9)], [], null, null); writeFileSync(join(d, "judge-1.json"), j1); writeFileSync(join(d, "judge-2.json"), j2); return d; }, ok = JSON.stringify({ sections: [{ id: "組1", category: "重複", reason: "同じ" }], skills: [] });
r = run([wj("shape", JSON.stringify({ error: "json のコードブロックがない" }), ok)]);
t("形の違う判定の JSON は、判定がないとして扱い、調べきれなかったとし、終了コード 0", r.code === 0 && r.j.verdict === "調べきれなかった" && r.j.unjudged.includes("組1") && r.j.judge_errors.length === 1 && r.j.judge_errors[0].includes("json のコードブロックがない"));
r = run([wj("broken", "{ 壊れた", ok)]);
t("JSON として読めない判定の JSON も、判定がないとして扱い、終了コード 0", r.code === 0 && r.j.verdict === "調べきれなかった" && r.j.judge_errors[0].startsWith("judge-1.json"));
const od = case_("display", [sec("組1", 1)], [sk("a", "スキル1")], { sections: [{ id: "組1", category: "重複" }], skills: [{ id: "スキル1", category: "別の役目" }] }, { sections: [{ id: "組1", category: "意図した詳しい説明" }], skills: [{ id: "スキル1", category: "別の役目" }] });
r = run([od]);
t("結果の JSON を --out のパスに書き、報告の HTML のパスの行で終わる合否の表示の文を標準出力に出す", r.code === 0 && existsSync(r.file) && r.out === "重複の検査の合否\n- 合否: 合格(重大 0 件、注意 1 件)\n- 1 本の中の重複: 候補 1 件、指摘 1 件、済み\n- スキルどうしの重なり: 比べたスキル 1 本、指摘 0 件、済み\n- 判定がない候補: なし\n- 報告の HTML: reports/sample-skill-重複の検査-202611191230.html\n");
t("報告の HTML のパスを、報告の出力先のフォルダと、調べたスキルのフォルダの名前と、年月日時分から決め、結果の JSON の report と stamp に書く", r.j && r.j.stamp === "202611191230" && r.j.report.dir === "reports" && r.j.report.shown === "reports/sample-skill-重複の検査-202611191230.html" && r.j.report.path.endsWith("/reports/sample-skill-重複の検査-202611191230.html"));
r = run([od], ["--report-dir", "out\\sub/", "--time", "202611191230"]);
t("表示のパスは、報告の出力先のフォルダの区切りを / にし、末尾の / を除いてつなぐ", r.j && r.j.report.shown === "out/sub/sample-skill-重複の検査-202611191230.html");
t("引数がないときは、終了コード 2", raw([]) === 2);
t("--report-dir がないときは、終了コード 2", raw([od, "--out", join(D, "x.json")]) === 2);
t("--out がないときは、終了コード 2", raw([od, "--report-dir", "reports"]) === 2);
t("--time が 12 桁の数字でないときは、終了コード 2", run([od], ["--report-dir", "reports", "--time", "2026"]).code === 2);
t("候補の JSON がないフォルダは、終了コード 2", run([D]).code === 2);
process.exit(fail);
