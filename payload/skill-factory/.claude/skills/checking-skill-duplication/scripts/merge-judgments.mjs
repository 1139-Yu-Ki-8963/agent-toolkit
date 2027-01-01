#!/usr/bin/env node
// 目的: 候補と判定者 2 人の判定をまとめ、指摘と合否と報告の HTML のパスを決める
// 引数: <候補と判定の JSON のフォルダ> --out <結果の JSON のパス> --report-dir <報告の出力先のフォルダ> [--time <年月日時分の 12 桁>]
// 読むもの: フォルダの duplicate-sections.json、similar-skills.json、judge-1.json、judge-2.json
// 書くもの: --out のファイルと、合否の文(標準出力)
// 終了コード: 0 は合否を決めた(不合格のときも 0)。2 は中止(引数の誤りか、読めないか、書けない)
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join, basename, resolve } from "node:path";
const A = process.argv.slice(2), oi = A.indexOf("--out"), ri = A.indexOf("--report-dir"), ti = A.indexOf("--time"), OUT = oi >= 0 ? A[oi + 1] : "", RD = ri >= 0 ? A[ri + 1] : "", TIME = ti >= 0 ? A[ti + 1] : "", X = new Set([oi, ri, ti].filter(v => v >= 0).flatMap(v => [v, v + 1])), P = A.filter((a, i) => !X.has(i)), DIR = P[0];
if (P.length !== 1 || !OUT || !RD || (ti >= 0 && !/^\d{12}$/.test(TIME || "")) || !existsSync(DIR) || !statSync(DIR).isDirectory()) { console.error("理由: 引数の数が違うか、渡したパスにファイルがない。渡し方: node scripts/merge-judgments.mjs <候補と判定の JSON のフォルダ> --out <結果の JSON のパス> --report-dir <報告の出力先のフォルダ> [--time <年月日時分の 12 桁>]\nユーザーが次にすること: 依頼のパスを確かめてから、もう一度実行する。"); process.exit(2); }
const rd = f => JSON.parse(readFileSync(join(DIR, f), "utf8")), JE = [];
let C, K;
try { C = rd("duplicate-sections.json"); K = rd("similar-skills.json"); if (!Array.isArray(C.pairs) || !Array.isArray(K.skills)) throw new Error("pairs か skills を持たない"); } catch (e) { console.error(`理由: 候補の JSON を読めない: ${e.message}。\nユーザーが次にすること: もう一度実行する。`); process.exit(2); }
const J = ["judge-1.json", "judge-2.json"].map(f => { if (!existsSync(join(DIR, f))) return null; let j = null; try { j = rd(f); } catch { JE.push(`${f}(JSON として読めない)`); return null; } if (j && Array.isArray(j.sections) && Array.isArray(j.skills)) return j; JE.push(`${f}(${j && typeof j.error === "string" ? j.error : "sections と skills の配列を持たない"})`); return null; });
const SC = ["重複", "意図した詳しい説明", "型が求める繰り返し", "同じ話題で目的が違う"], KC = ["役目が同じ", "役目が一部重なる", "別の役目"], F = [], open = [];
const pick = (list, key, val, cats) => J.map(j => { const m = j && Array.isArray(j[list]) ? j[list].filter(x => x && x[key] === val) : [], r = m.length === 1 ? m[0] : null; return r && cats.includes(r.category) ? r : null; });
const judged = { sections: [], skills: [] };
for (const p of C.pairs) { const r = pick("sections", "id", p.id, SC), cats = r.map(x => x && x.category), why = r.map(x => x && String(x.reason || "")); judged.sections.push({ id: p.id, similarity: p.similarity, a: `${p.a.file}:${p.a.line}`, b: `${p.b.file}:${p.b.line}`, categories: cats, reasons: why });
  if (r.includes(null)) { open.push(p.id); continue; } const n = cats.filter(c => c === "重複").length; if (!n) continue;
  F.push({ check: "1 本の中の重複", severity: n === 2 ? "重大" : "注意", item: p.id, file: p.a.file, line: p.a.line, other: `${p.b.file}:${p.b.line}`, similarity: p.similarity, categories: cats, reasons: why, message: n === 2 ? `「${p.a.heading}」と「${p.b.heading}」が、同じ指示を繰り返している(判定者 2 人とも「重複」)。` : `「${p.a.heading}」と「${p.b.heading}」を、判定者の 1 人が「重複」とし、もう 1 人が「${cats.find(c => c !== "重複")}」とした。`, fix: "片方の節だけに中身を残し、もう片方の節からは、残した節を指す。" }); }
for (const s of K.skills) { const r = pick("skills", "id", s.id, KC), cats = r.map(x => x && x.category), why = r.map(x => x && String(x.reason || "")); judged.skills.push({ id: s.id, name: s.name, similarity: s.similarity, categories: cats, reasons: why });
  if (r.includes(null)) { open.push(`${s.id}(${s.name})`); continue; } const same = cats.filter(c => c === "役目が同じ").length, hit = cats.filter(c => c !== "別の役目").length; if (!hit) continue;
  F.push({ check: "スキルどうしの重なり", severity: same === 2 ? "重大" : "注意", item: s.name, file: "SKILL.md", line: 0, other: s.folder, similarity: s.similarity, categories: cats, reasons: why, message: same === 2 ? `スキル ${s.name} と、役目が同じ(判定者 2 人とも「役目が同じ」)。` : `スキル ${s.name} と、役目が重なる(判定: ${cats.join("、")})。`, fix: same === 2 ? "2 本を 1 本にまとめるか、片方の役目を変える。" : "description の「発動しない場面は」の文に、もう片方のスキルが受け持つ依頼を書く。" }); }
F.sort((x, y) => ["重大", "注意"].indexOf(x.severity) - ["重大", "注意"].indexOf(y.severity) || x.check.localeCompare(y.check) || (y.similarity - x.similarity));
const checks = [{ name: "1 本の中の重複", status: C.status === "済み" && !C.pairs.some(p => open.includes(p.id)) ? "済み" : "調べきれなかった", candidates: C.pairs.length, over_limit: C.over_limit || 0, findings: F.filter(f => f.check === "1 本の中の重複").length }, { name: "スキルどうしの重なり", status: ["済み", "対象なし"].includes(K.status) && !K.skills.some(s => open.includes(`${s.id}(${s.name})`)) ? K.status : "調べきれなかった", candidates: K.skills.length, over_limit: K.over_limit || 0, findings: F.filter(f => f.check === "スキルどうしの重なり").length, unreadable: K.unreadable || [], description_unreadable: K.description === "" }];
const counts = { 重大: F.filter(f => f.severity === "重大").length, 注意: F.filter(f => f.severity === "注意").length }, verdict = counts.重大 ? "不合格" : checks.some(c => c.status === "調べきれなかった") ? "調べきれなかった" : "合格";
const skill = basename(C.target || ""), d = new Date(), pad = n => String(n).padStart(2, "0"), stamp = TIME || `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`, name = `${skill}-重複の検査-${stamp}.html`, report = { dir: RD, path: join(resolve(RD), name), shown: `${RD.split("\\").join("/").replace(/\/+$/, "")}/${name}` };
const shown = ["重複の検査の合否", `- 合否: ${verdict}(重大 ${counts.重大} 件、注意 ${counts.注意} 件)`, `- 1 本の中の重複: 候補 ${checks[0].candidates} 件、指摘 ${checks[0].findings} 件、${checks[0].status}`, `- スキルどうしの重なり: 比べたスキル ${checks[1].candidates} 本、指摘 ${checks[1].findings} 件、${checks[1].status}`, `- 判定がない候補: ${open.join("、") || "なし"}`, `- 報告の HTML: ${report.shown}`].join("\n");
try { writeFileSync(OUT, JSON.stringify({ skill, target: C.target, catalog: K.catalog, stamp, report, verdict, counts, shown, unjudged: open, judge_errors: JE, checks, findings: F, judged }, null, 2) + "\n"); } catch (e) { console.error(`理由: 結果の JSON を書けない: ${e.message}。\nユーザーが次にすること: 一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。`); process.exit(2); }
console.log(shown);
process.exitCode = 0;
