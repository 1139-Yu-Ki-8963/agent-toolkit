#!/usr/bin/env node
// 目的: render-html.mjs の出力と終了コードを、一時フォルダの架空の入力で確かめる
// 引数: なし
// 読むもの: scripts/render-html.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わると消す)
// 終了コード: 0 はすべて成功。1 は失敗したテストがある
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "render-html.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-render-html-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let fail = 0;
const run = args => { const r = spawnSync(process.execPath, [S, ...args], { encoding: "utf8" }); return { code: r.status, out: r.stdout.trim() }; };
const t = (name, cond) => { console.log(`${cond ? "成功" : "失敗"}: ${name}`); if (!cond) fail = 1; };
const file = join(D, "out", "sample-skill-構造と危険の静的チェック-202611191230.html");
const score = { skill: "sample-skill", target: "/x/sample-skill", stamp: "202611191230", report: { dir: "out", path: file, shown: "out/sample-skill-構造と危険の静的チェック-202611191230.html" }, names: { "check-schema": "フロントマターの形", "check-unicode": "見えない文字" }, structure: { score: 87, raw_score: 87, threshold: 70, pass: true, counts: { 重大: 0, 注意: 1, 参考: 0 }, dimensions: [{ name: "正しさ", weight: 0.35, deduction: 30, score: 70, weighted: 24.5 }] }, danger: { pass: false, counts: { 重大: 1, 注意: 0, 参考: 2 } }, advice: { counts: { 重大: 0, 注意: 0, 参考: 0 } }, checks: [{ script: "check-schema", name: "フロントマターの形", status: "済み", findings: 2 }, { script: "check-unicode", name: "見えない文字", status: "調べられなかった", findings: 0, packages: [] }], metrics: [{ label: "SKILL.md の行数", value: 600, limit: 500, unit: "行", over: true }], findings: [{ check: "check-schema", item: "XML のタグ", kind: "危険", severity: "重大", dimension: null, deduction: 0, file: "SKILL.md", line: 3, message: "<script>alert(1)</script> がある。", fix: "消す。" }, { check: "check-schema", item: "BOM", kind: "構造", severity: "注意", dimension: "正しさ", deduction: 10, file: "SKILL.md", line: 0, message: "BOM がある。", fix: "消す。" }] };
const sj = join(D, "score.json"); writeFileSync(sj, JSON.stringify(score));
let r = run([sj]);
t("終了コード 0 で、点数の JSON の報告のパスに HTML を書き、そのパスを出す", r.code === 0 && r.out === file && existsSync(file));
const h = existsSync(file) ? readFileSync(file, "utf8") : "";
t("1 枚目の札は、構造の点数を大きな字で出し、構造の合格と危険の不合格を持つ", h.includes("<div class=\"card\"><div>構造の点数と危険の合否</div><div class=\"big\">87.0 点</div><div>構造: <span class=\"pass\">合格</span>(合格ライン 70 点)、危険: <span class=\"fail\">不合格</span></div></div>"));
t("2 枚目からの札は、検査ごとに、日本語の検査の名前と指摘の数を大きな字で出し、重さごとの件数を持つ(重さ「参考」を持つ検査は参考の件数も持つ)", h.includes("<div class=\"card\"><div>フロントマターの形</div><div class=\"big\">2 件</div><div>重大 1 件、注意 1 件</div></div>") && h.includes("<div class=\"card\"><div>見えない文字</div><div class=\"big\">0 件</div><div>重大 0 件、注意 0 件、参考 0 件</div></div>"));
t("HTML は、指摘の中身の山かっこを文字に置き換える", h.includes("&lt;script&gt;alert(1)&lt;/script&gt;") && !h.includes("<script>alert") && h.split("<script>").length === 2);
t("HTML は、<head> の中の </style> のあとに、明るい表示と暗い表示の切り替えの JS(assets/skill-output-theme.js の全文)を <script> で囲んで持つ", h.includes(`</style><script>${readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "skill-output-theme.js"), "utf8")}</script></head>`));
t("HTML は、外部のファイルを読み込まない", !/<(link|script)\b[^>]*(href|src)=/i.test(h) && !/@import|url\(/i.test(h));
t("指摘の一覧の列は、重さ、検査、項目、ファイル、行、中身、直し方から始まり、区分と減点(分野)が続く", h.includes("<tr><th>重さ</th><th>検査</th><th>項目</th><th>ファイル</th><th>行</th><th>中身</th><th>直し方</th><th>区分</th><th>減点(分野)</th></tr>"));
t("列「検査」の値は、日本語の検査の名前", h.includes("<td>フロントマターの形</td>") && !h.includes("<td>check-schema</td>"));
t("行がない指摘の列「行」は「なし」", h.includes("<td class=\"num\">なし</td>"));
t("参考の上限を超えた値と、状態「調べられなかった」を、黄の字で出す", h.includes("<span class=\"warn\">超える</span>") && h.includes("<span class=\"warn\">調べられなかった</span>") && h.includes(".warn{color:var(--so-warn);font-weight:var(--so-weight-h1)}"));
t("検査ごとの状態の表は、列「検査」「状態」「指摘の数」「補足」で、検査を日本語の名前で書く", h.includes("<tr><th>検査</th><th>状態</th><th>指摘の数</th><th>補足</th></tr>") && h.includes("<td>見えない文字</td>"));
t("題名の下に、薄い字で、作った日時を置き、調べたスキルのフォルダと報告の出力先のフォルダは、詳しい記録の中だけに出す", h.includes("<p class=\"mute\">作った日時: 2026-11-19 12:30</p>") && /<summary>詳しい記録<\/summary>[\s\S]*<code class=\"so-code\">\/x\/sample-skill<\/code>/.test(h));
t("HTML は、日本語の文書として書く", h.includes('<html lang="ja">'));
t("同じ名前のファイルがあるときは、終了コード 2", run([sj]).code === 2);
writeFileSync(join(D, "nofirst.json"), JSON.stringify({ ...score, report: { path: join(D, "out2", "a.html"), shown: "a.html" }, findings: [] }));
r = run([join(D, "nofirst.json")]);
t("重さ「重大」の指摘がないときは、「重さ「重大」の指摘は、ありません。」と書く", r.code === 0 && readFileSync(join(D, "out2", "a.html"), "utf8").includes("<p>重さ「重大」の指摘は、ありません。</p>"));
writeFileSync(join(D, "bad.json"), "{}");
t("点数の JSON の形が違うときは、終了コード 2", run([join(D, "bad.json")]).code === 2);
t("引数がないときは、終了コード 2", run([]).code === 2);
process.exit(fail);
