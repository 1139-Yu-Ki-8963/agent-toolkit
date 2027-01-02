#!/usr/bin/env node
// 目的: render-html.mjs の出力と終了コードを、一時フォルダの架空の入力で確かめる
// 引数: なし
// 読むもの: scripts/render-html.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わると消す)
// 終了コード: 0 はすべて成功。1 は失敗したテストがある
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "render-html.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-render-html-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let fail = 0;
const t = (name, cond) => { console.log(`${cond ? "成功" : "失敗"}: ${name}`); if (!cond) fail = 1; };
const run = args => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const f = join(D, "out", "sample-skill-重複の検査-202611191230.html");
const R = { skill: "sample-skill", target: "/x/sample-skill", catalog: "/x", stamp: "202611191230", report: { dir: "out", path: f, shown: "out/sample-skill-重複の検査-202611191230.html" }, verdict: "不合格", counts: { 重大: 1, 注意: 0 }, unjudged: [], checks: [{ name: "1 本の中の重複", status: "済み", candidates: 1, over_limit: 0, findings: 1 }, { name: "スキルどうしの重なり", status: "済み", candidates: 0, over_limit: 0, findings: 0 }], findings: [{ check: "1 本の中の重複", severity: "重大", item: "組1", file: "SKILL.md", line: 10, other: "references/x.md:3", similarity: 1, categories: ["重複", "重複"], reasons: ["<script>同じ</script>", "同じ"], message: "同じ指示を繰り返している。", fix: "片方を残す。" }], judged: { sections: [{ id: "組1", similarity: 1, a: "SKILL.md:10", b: "references/x.md:3", categories: ["重複", "重複"], reasons: ["同じ", "同じ"] }], skills: [] } };
writeFileSync(join(D, "result.json"), JSON.stringify(R));
let r = run([join(D, "result.json")]);
const h = existsSync(f) ? readFileSync(f, "utf8") : "";
t("結果の JSON の報告のパスに報告の HTML を書き、そのパスを出す", r.status === 0 && r.stdout.trim() === f && h.startsWith("<!doctype html>"));
t("合否、重さごとの数、指摘、候補と判定、検査ごとの状態を持つ", ["不合格", "重大 1 件、注意 0 件", "最初に直す指摘", "1 本の中の重複の候補と判定", "検査ごとの状態", "references/x.md:3"].every(s => h.includes(s)));
t("題名の下に、薄い字で、結果の JSON の年月日時分から作った日時を置き、調べたスキルのフォルダと比べたスキルの置き場は、詳しい記録の中だけに出す", h.includes("<p class=\"mute\">作った日時: 2026-11-19 12:30</p>") && /<summary>詳しい記録<\/summary>[\s\S]*<code class=\"so-code\">\/x\/sample-skill<\/code>/.test(h));
t("指摘の一覧の列を、重さ、検査、項目、ファイル、行、中身、直し方から始め、固有の列を後ろに置く", h.includes("<th>重さ</th><th>検査</th><th>項目</th><th>ファイル</th><th>行</th><th>中身</th><th>直し方</th><th>相手</th><th>文字の近さ</th><th>判定の理由</th>") && h.includes('<td class="path">SKILL.md</td><td class="num">10</td>'));
t("検査ごとの状態の表を、検査、状態、指摘の数、補足の列にし、候補の数を補足に書く", h.includes("<th>検査</th><th>状態</th><th>指摘の数</th><th>補足</th>") && h.includes("候補 1 件、上限を超えて判定しなかった候補 0 件") && h.includes("比べたスキル 0 本、上限を超えて判定しなかったスキル 0 本"));
t("結果の札の 2 枚目からは、指摘の数と、重さごとの件数を出す", h.includes('<div class="card"><div>1 本の中の重複</div><div class="big">1 件</div><div>重大 1 件、注意 0 件</div></div>'));
t("重さ「参考」の色を持つ決まったスタイルを使う", h.includes(".s2{color:var(--so-accent)}") && h.includes("--so-accent: #1f4e8c"));
t("判定の理由の山かっこを文字に置き換える", h.includes("&lt;script&gt;") && !h.includes("<script>同じ") && h.split("<script>").length === 2);
t("<head> の中の </style> のあとに、明るい表示と暗い表示の切り替えの JS(assets/skill-output-theme.js の全文)を <script> で囲んで持つ", h.includes(`</style><script>${readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "skill-output-theme.js"), "utf8")}</script></head>`));
t("同じ名前のファイルがあるときは、書かずに終了コード 2", run([join(D, "result.json")]).status === 2);
const f2 = join(D, "out2", "sample-skill-重複の検査-202611191231.html");
const R2 = { ...R, stamp: "202611191231", report: { dir: "out2", path: f2, shown: "out2/sample-skill-重複の検査-202611191231.html" }, verdict: "合格", counts: { 重大: 0, 注意: 1 }, findings: [{ ...R.findings[0], check: "スキルどうしの重なり", severity: "注意", file: "SKILL.md", line: 0, other: "/x/other" }] };
writeFileSync(join(D, "result2.json"), JSON.stringify(R2));
r = run([join(D, "result2.json")]);
const h2 = existsSync(f2) ? readFileSync(f2, "utf8") : "";
t("ない報告の出力先のフォルダを作って書き、重大の指摘がないときは「重さ「重大」の指摘は、ありません。」と書き、行がない指摘の行を「なし」にする", r.status === 0 && h2.includes("<p>重さ「重大」の指摘は、ありません。</p>") && h2.includes('<td class="path">SKILL.md</td><td class="num">なし</td>'));
t("引数がないときは、終了コード 2", run([]).status === 2);
t("引数が 2 つ以上のときは、終了コード 2", run([join(D, "result2.json"), join(D, "out3")]).status === 2);
writeFileSync(join(D, "bad.json"), "{}");
t("決めた形でない結果の JSON は、終了コード 2", run([join(D, "bad.json")]).status === 2);
const { report, ...noReport } = R2;
writeFileSync(join(D, "noreport.json"), JSON.stringify(noReport));
t("報告のパスを持たない結果の JSON は、終了コード 2", run([join(D, "noreport.json")]).status === 2);
writeFileSync(join(D, "badstamp.json"), JSON.stringify({ ...R2, stamp: "2026" }));
t("年月日時分が 12 桁の数字でない結果の JSON は、終了コード 2", run([join(D, "badstamp.json")]).status === 2);
process.exit(fail);
