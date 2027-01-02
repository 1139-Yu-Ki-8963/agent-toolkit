#!/usr/bin/env node
// 目的: 指摘の JSON をまとめ、構造の点数と危険の合否と報告の HTML のパスを決める
// 引数: <指摘の JSON のフォルダ> --out <点数の JSON のパス> --report-dir <報告の出力先のフォルダ> [--time <年月日時分の 12 桁>] [--result <結果の JSON の書き先>]
// 読むもの: フォルダの指摘の JSON
// 書くもの: --out のファイル、--result のファイル、構造の点数と危険の合否の文(標準出力)
// 終了コード: 0 は点数と合否を決めた(不合格のときも 0)。2 は中止(引数の誤りか、読めないか、書けない)
import { readFileSync, writeFileSync, existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, basename, dirname, resolve, sep } from "node:path";
const A = process.argv.slice(2), oi = A.indexOf("--out"), ri = A.indexOf("--report-dir"), ti = A.indexOf("--time"), si = A.indexOf("--result"), RES = si >= 0 ? A[si + 1] : "", OUT = oi >= 0 ? A[oi + 1] : "", RD = ri >= 0 ? A[ri + 1] : "", TIME = ti >= 0 ? A[ti + 1] : "", X = new Set([oi, ri, ti, si].filter(v => v >= 0).flatMap(v => [v, v + 1])), P = A.filter((a, i) => !X.has(i)), DIR = P[0];
if (P.length !== 1 || !OUT || !RD || (si >= 0 && !RES) || (ti >= 0 && !/^\d{12}$/.test(TIME || "")) || !existsSync(DIR) || !statSync(DIR).isDirectory()) { console.error("理由: 引数の数が違うか、渡したパスにファイルがない。渡し方: node scripts/score.mjs <指摘の JSON のフォルダ> --out <点数の JSON のパス> --report-dir <報告の出力先のフォルダ> [--time <年月日時分の 12 桁>] [--result <結果の JSON の書き先>]\nユーザーが次にすること: 依頼のパスを確かめてから、もう一度実行する。"); process.exit(2); }
let R;
try { R = readdirSync(DIR).filter(f => f.endsWith(".json")).sort().map(f => JSON.parse(readFileSync(join(DIR, f), "utf8"))); } catch (e) { console.error(`理由: 指摘の JSON を読めない: ${e.message}。\nユーザーが次にすること: もう一度実行する。`); process.exit(2); }
const W = { 正しさ: 0.35, 見つけやすさ: 0.25, 信頼性: 0.25, 効率: 0.15 }, PASS = 70, KO = ["危険", "構造", "助言"], SO = ["重大", "注意", "参考"], SRC = { CRITICAL: "重大", HIGH: "重大", MEDIUM: "注意", LOW: "注意", INFO: "参考" }, ST = ["済み", "対象なし", "調べられなかった"];
const NAMES = { "check-schema": "フロントマターの形", "check-structure": "本文とフォルダの形", "check-harness": "同じ名前のスキル", "ai-structure": "日本語の章の中身(AI の推論)", "check-unicode": "見えない文字", "ai-danger": "AI を乗っ取る書き方(AI の推論)", };
const badF = f => !f || !KO.includes(f.kind) || !SO.includes(f.severity) || SRC[f.source_severity] !== f.severity || (f.kind === "構造" ? !(f.dimension in W) || !(Number(f.deduction) >= 0) : f.dimension !== null || f.deduction !== 0);
const unknown = R.find(r => !(r.script in NAMES)), badR = R.find(r => !Array.isArray(r.findings) || !ST.includes(r.status || "済み")), badT = new Set(R.map(r => r.target)).size !== 1 || typeof (R[0] || {}).target !== "string" || !R[0].target, badX = R.flatMap(r => Array.isArray(r.findings) ? r.findings : []).find(badF);
const why = !R.length ? "指摘の JSON が 1 つもない" : unknown ? `知らない検査「${unknown.script}」の JSON がある` : badR ? `findings の配列か、決まった状態を持たない JSON「${badR.script}」がある` : badT ? "調べたスキルのフォルダ(target)が、JSON の間で揃っていない" : badX ? `区分、重さ、細かい重さ、分野、減点のどれかが表にない値の指摘がある(${JSON.stringify(badX).slice(0, 200)})` : "";
if (why) { console.error(`理由: 指摘の JSON の形が違う: ${why}。\nユーザーが次にすること: もう一度実行する。`); process.exit(2); } for (const k of Object.keys(NAMES)) if (!R.some(r => r.script === k)) R.push({ script: k, target: R[0].target, status: "調べられなかった", findings: [] });
const all = R.flatMap(r => r.findings).sort((a, b) => KO.indexOf(a.kind) - KO.indexOf(b.kind) || SO.indexOf(a.severity) - SO.indexOf(b.severity) || String(a.file).localeCompare(String(b.file)) || (a.line || 0) - (b.line || 0));
const r1 = x => Number.isInteger(x * 4) && !Number.isInteger(x * 2) ? (Math.floor(x * 10) % 2 ? Math.floor(x * 10) + 1 : Math.floor(x * 10)) / 10 : Number(x.toFixed(1));
const dims = Object.entries(W).map(([name, weight]) => { const ded = all.filter(f => f.kind === "構造" && f.dimension === name).reduce((s, f) => s + Number(f.deduction), 0), score = Math.max(0, 100 - ded); return { name, weight, deduction: ded, score, weighted: r1(score * weight) }; });
// 危険の合否はスクリプトの指摘だけで決める。AI の指摘は、一覧に残すが、合否と件数に数えない。
const aiDanger = new Set(R.filter(r => r.script === "ai-danger").flatMap(r => r.findings));
const raw = dims.reduce((s, d) => s + d.score * d.weight, 0), count = k => Object.fromEntries(SO.map(s => [s, all.filter(f => f.kind === k && f.severity === s && !aiDanger.has(f)).length])), sc = count("構造"), dc = count("危険"), ac = count("助言");
const target = R[0].target, skill = basename(target), d = new Date(), pad = n => String(n).padStart(2, "0"), stamp = TIME || `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`, name = `${skill}-構造と危険の静的チェック-${stamp}.html`;
const DK = ["check-unicode"], dr = R.filter(r => DK.includes(r.script)), miss = dr.filter(r => r.status === "調べられなかった");
const st = { score: r1(raw), raw_score: raw, threshold: PASS, pass: raw >= PASS && sc.重大 === 0, dimensions: dims, counts: sc }, dg = { pass: dc.重大 === 0 && miss.length === 0, counts: dc }, ng = R.filter(r => r.status === "調べられなかった").map(r => NAMES[r.script]);
const out = { skill, target, stamp, report: { dir: RD, path: join(resolve(RD), name), shown: `${RD.split("\\").join("/").replace(/\/+$/, "")}/${name}` }, names: NAMES, structure: st, danger: dg, advice: { counts: ac }, checks: R.map(r => ({ script: r.script, name: NAMES[r.script], status: r.status || "済み", findings: r.findings.length, ...(r.packages ? { packages: r.packages } : {}), ...(r.license !== undefined ? { license: r.license } : {}) })), metrics: R.flatMap(r => r.metrics || []), findings: all };
const verdict = st.pass ? "合格" : "不合格";
const text = ["構造の点数と危険の合否", `- 構造の点数: ${st.score.toFixed(1)} 点(合格ライン ${PASS} 点、${verdict})`, `- 危険の合否: ${dg.pass ? "合格" : "不合格"}(重大 ${dc.重大} 件、注意 ${dc.注意} 件、参考 ${dc.参考} 件)`, `- 構造の指摘: 重大 ${sc.重大} 件、注意 ${sc.注意} 件`, `- AI エージェントごとの読み込みの助言: ${ac.参考} 件`, `- 調べられなかった検査: ${ng.join("、") || "なし"}`, `- 報告の HTML: ${out.report.shown}`].join("\n");
try { writeFileSync(OUT, JSON.stringify({ ...out, text }, null, 2) + "\n"); } catch (e) { console.error(`理由: 点数の JSON を書けない: ${e.message}。\nユーザーが次にすること: 一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。`); process.exit(2); }
if (RES) {
  const s = R.find(r => r.script === "check-schema"), p = resolve(RES), up = existsSync(dirname(p)) ? realpathSync(dirname(p)) : "", tr = existsSync(target) ? realpathSync(target) : resolve(target), bad = all.filter(f => f.kind === "危険" && f.severity === "重大" && !aiDanger.has(f));
  const ngWhy = !s || !s.started || !s.content_hash ? "check-schema の JSON に、調べを始めた日時か、スキルの中身のハッシュ値がない" : !up || up === tr || up.startsWith(tr + sep) || existsSync(p) ? `${p} が、調べるスキルのフォルダの外の、あるフォルダの下の、まだないファイルでない` : "";
  if (ngWhy) { console.error(`理由: 結果の JSON を書けない: ${ngWhy}。\nユーザーが次にすること: 結果の JSON の書き先を、調べるスキルのフォルダの外の、まだないファイルのパスにしてから、もう一度実行する。`); process.exit(2); }
  const res = { 種類: "危険", スキル: skill, 日時: s.started, スキルの中身のハッシュ値: s.content_hash, 合否: dg.pass ? "合格" : "不合格", 件数: { 合格: dr.filter(r => (r.status || "済み") === "済み" && !r.findings.some(f => f.kind === "危険" && f.severity === "重大")).length, 不合格: bad.length, 判定できない: miss.length, 未実施: dr.filter(r => r.status === "対象なし").length }, 指摘: [...bad.map(f => ({ 結果: "不合格", 理由: `${f.file}:${f.line}: ${f.item}: ${f.message}` })), ...miss.map(r => ({ 結果: "判定できない", 理由: `${NAMES[r.script]}を調べられなかった` }))] };
  try { writeFileSync(p, JSON.stringify(res, null, 2) + "\n"); } catch (e) { console.error(`理由: 結果の JSON を書けない: ${e.message}。\nユーザーが次にすること: 結果の JSON の書き先を、調べるスキルのフォルダの外の、まだないファイルのパスにしてから、もう一度実行する。`); process.exit(2); }
}
console.log(text);
process.exitCode = 0;
