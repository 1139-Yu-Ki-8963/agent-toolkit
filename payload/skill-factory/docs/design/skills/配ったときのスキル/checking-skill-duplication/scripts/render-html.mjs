#!/usr/bin/env node
// 目的: 結果の JSON から報告の HTML を書き、重複の検査の合否の文を出す
// 引数: <結果の JSON のパス>
// 読むもの: 結果の JSON、assets/ の skill-output.css と skill-output-theme.js
// 書くもの: 結果の JSON が持つパスの報告の HTML
// 終了コード: 0 は書いた。2 は中止(引数の誤りか、読めないか、同じ名前のファイルがあるか、書けない)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const SO_CSS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "skill-output.css"), "utf8"); const SO_JS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "skill-output-theme.js"), "utf8"); const P = process.argv.slice(2);
if (P.length !== 1 || !existsSync(P[0])) { console.error("理由: 引数の数が違うか、渡したパスにファイルがない。渡し方: node scripts/render-html.mjs <結果の JSON のパス>\nユーザーが次にすること: 依頼のパスを確かめてから、もう一度実行する。"); process.exit(2); }
let S;
try { S = JSON.parse(readFileSync(P[0], "utf8")); if (!S.verdict || !Array.isArray(S.findings) || !Array.isArray(S.checks) || !S.judged || !S.report || !S.report.path || !/^\d{12}$/.test(S.stamp || "")) throw new Error("verdict、findings、checks、judged、report、stamp を持たない"); } catch (e) { console.error(`理由: 結果の JSON を読めない: ${e.message}。\nユーザーが次にすること: もう一度実行する。`); process.exit(2); }
const file = S.report.path;
if (existsSync(file)) { console.error(`理由: 同じ名前のファイルがある: ${file}。\nユーザーが次にすること: 1 分待ってから、もう一度実行する。`); process.exit(2); }
const e = v => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"), cl = { 合格: "pass", 不合格: "fail", 調べきれなかった: "warn" };
// 値がないときは「なし」と出す。フォルダ付きの場所は、本文にはファイルの名前だけを出し、全文は「詳しい記録」に集める
const nz = v => (v === undefined || v === null || v === "" ? "なし" : e(v)), base = v => String(v ?? "").replace(/^.*\//, ""), pth = v => nz(base(v)), places = new Set();
const keep = (...v) => { v.forEach(x => { if (x && /[\\/]/.test(String(x))) places.add(String(x)); }); };
const sev = s => `<span class="sev s${["重大", "注意", "参考"].indexOf(s)}">${e(s)}</span>`, cats = c => e((c || []).map(x => x || "判定がない").join("、")), why = r => (r || []).map((x, i) => `判定者 ${i + 1}: ${e(x || "判定がない")}`).join("<br>"), cnt = n => `重大 ${S.findings.filter(f => f.check === n && f.severity === "重大").length} 件、注意 ${S.findings.filter(f => f.check === n && f.severity === "注意").length} 件`;
const note = c => (c.name === "スキルどうしの重なり" ? [`比べたスキル ${c.candidates} 本`, `上限を超えて判定しなかったスキル ${c.over_limit || 0} 本`, ...((c.unreadable || []).length ? [`読めないスキル: ${c.unreadable.join("、")}`] : []), ...(c.description_unreadable ? ["調べるスキルの description を読めない"] : [])] : [`候補 ${c.candidates} 件`, `上限を超えて判定しなかった候補 ${c.over_limit || 0} 件`]).join("、");
const row = f => { keep(f.file, f.other); return `<tr><td>${sev(f.severity)}</td><td>${e(f.check)}</td><td>${nz(f.item)}</td><td class="path">${pth(f.file)}</td><td class="num">${f.line ? e(f.line) : "なし"}</td><td>${nz(f.message)}</td><td>${nz(f.fix)}</td><td class="path">${pth(f.other)}</td><td class="num">${nz(f.similarity)}</td><td>${why(f.reasons) || "なし"}</td></tr>`; };
const table = (rows, empty) => rows.length ? `<div class="wrap"><table><thead><tr><th>重さ</th><th>検査</th><th>項目</th><th>ファイル</th><th>行</th><th>中身</th><th>直し方</th><th>相手</th><th>文字の近さ</th><th>判定の理由</th></tr></thead><tbody>${rows.map(row).join("")}</tbody></table></div>` : `<p>${empty}</p>`;
const sec = (h, body) => `<section class="so-card"><h2>${h}</h2>\n${body}</section>`;
keep(S.target, S.catalog);
const sections = S.judged.sections.length ? `<div class="wrap"><table><thead><tr><th>候補</th><th>文字の近さ</th><th>節 1</th><th>節 2</th><th>判定</th><th>判定の理由</th></tr></thead><tbody>${S.judged.sections.map(x => { keep(x.a, x.b); return `<tr><td>${e(x.id)}</td><td class="num">${nz(x.similarity)}</td><td class="path">${pth(x.a)}</td><td class="path">${pth(x.b)}</td><td>${cats(x.categories)}</td><td>${why(x.reasons) || "なし"}</td></tr>`; }).join("")}</tbody></table></div>` : `<p>候補は、ありません。</p>`;
const skills = S.judged.skills.length ? `<div class="wrap"><table><thead><tr><th>スキル</th><th>文字の近さ</th><th>判定</th><th>判定の理由</th></tr></thead><tbody>${S.judged.skills.map(x => `<tr><td>${e(x.id)}: ${e(x.name)}</td><td class="num">${nz(x.similarity)}</td><td>${cats(x.categories)}</td><td>${why(x.reasons) || "なし"}</td></tr>`).join("")}</tbody></table></div>` : `<p>比べるスキルは、ありません。</p>`;
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(S.skill)} の重複の検査</title>
<style>${SO_CSS}
main{max-width:1200px;margin:0 auto;padding:var(--so-space-2xl) var(--so-space-lg) var(--so-space-3xl);display:flex;flex-direction:column;gap:var(--so-space-lg)}h1{margin:0 0 var(--so-space-xs)}h2{margin:0 0 var(--so-space-sm)}.so-card>p{margin:var(--so-space-sm) 0 0}.mute{color:var(--so-sub);font-size:var(--so-text-caption);line-height:var(--so-leading-caption)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0;overflow:hidden;margin-top:var(--so-space-lg)}.card{box-shadow:-1px -1px 0 0 var(--so-line-row);padding:var(--so-space-md) var(--so-space-lg)}.card .big{font-size:var(--so-text-h1);font-weight:var(--so-weight-h1)}.pass{color:var(--so-ok);font-weight:var(--so-weight-h1)}.fail{color:var(--so-fix);font-weight:var(--so-weight-h1)}.warn{color:var(--so-warn);font-weight:var(--so-weight-h1)}
.wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:640px;font-size:var(--so-text-menu)}th,td{border:0;border-bottom:1px solid var(--so-line-row);padding:var(--so-space-sm) var(--so-space-md);text-align:left;vertical-align:top}th{background:var(--so-th);color:var(--so-sub);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);white-space:nowrap;min-width:6em}.num{text-align:right;white-space:nowrap}.path{font-family:var(--so-mono);word-break:break-all}
.sev{font-weight:var(--so-weight-h1);white-space:nowrap}.s0{color:var(--so-fix)}.s1{color:var(--so-warn)}.s2{color:var(--so-accent)}.more{margin-top:var(--so-space-md)}.more>summary{cursor:pointer;font-size:var(--so-text-menu)}.files{list-style:none;margin:var(--so-space-sm) 0 0;padding:0;display:grid;gap:var(--so-space-xs)}</style><script>${SO_JS}</script></head>
<body><main>
<section class="so-card"><h1>${e(S.skill)} の重複の検査</h1>
<p class="mute">作った日時: ${e(S.stamp.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, "$1-$2-$3 $4:$5"))}</p>
<div class="cards"><div class="card"><div>重複の検査の合否</div><div class="big"><span class="${cl[S.verdict] || "warn"}">${e(S.verdict)}</span></div><div>重大 ${e(S.counts.重大)} 件、注意 ${e(S.counts.注意)} 件</div></div>
${S.checks.map(c => `<div class="card"><div>${e(c.name)}</div><div class="big">${e(c.findings)} 件</div><div>${cnt(c.name)}</div></div>`).join("")}</div></section>
${sec("合否の決め方", `<p>判定者 2 人が、候補を 1 件ずつ、別々に仕分けます。2 人とも「重複」か「役目が同じ」とした候補は重大、1 人だけが「重複」とした候補と、どちらかが「役目が同じ」か「役目が一部重なる」とした候補は注意です。重大が 1 件でもあれば不合格です。重大がなく、調べきれなかった検査があれば、調べきれなかったとします。調べきれなかったことは、重複がない証拠になりません。</p>\n`)}
${sec("最初に直す指摘(重さ「重大」)", table(S.findings.filter(f => f.severity === "重大"), "重さ「重大」の指摘は、ありません。") + "\n")}
${sec("指摘の一覧", table(S.findings, "指摘は、ありません。") + "\n")}
${sec("1 本の中の重複の候補と判定", sections + "\n")}
${sec("スキルどうしの重なりの候補と判定", skills + "\n")}
<section class="so-card"><h2>検査ごとの状態</h2>
<div class="wrap"><table><thead><tr><th>検査</th><th>状態</th><th>指摘の数</th><th>補足</th></tr></thead><tbody>${S.checks.map(c => `<tr><td>${e(c.name)}</td><td>${e(c.status)}</td><td class="num">${e(c.findings)}</td><td>${e(note(c))}</td></tr>`).join("")}</tbody></table></div>
<p class="mute">判定がない候補: ${e((S.unjudged || []).join("、") || "なし")}<br>形と違う判定: ${e((S.judge_errors || []).join("、") || "なし")}</p>
<details class="more"><summary>詳しい記録</summary><ul class="files">${[...places].map(x => `<li><code class="so-code">${e(x)}</code></li>`).join("")}</ul></details></section>
</main></body></html>
`;
try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, html); } catch (err) { console.error(`理由: 報告の HTML を書けない: ${err.message}。\nユーザーが次にすること: 報告の出力先のフォルダに書けるかを確かめてから、もう一度実行する。`); process.exit(2); }
console.log(S.shown ?? file.split("\\").join("/"));
process.exitCode = 0;
