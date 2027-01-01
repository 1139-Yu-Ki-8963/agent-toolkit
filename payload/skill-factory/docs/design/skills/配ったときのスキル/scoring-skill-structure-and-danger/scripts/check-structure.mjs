#!/usr/bin/env node
// 目的: SKILL.md の本文と、スキルのフォルダの形を調べ、指摘の JSON を書く
// 引数: <調べるスキルのフォルダ> [--out <指摘の JSON のパス>]
// 読むもの: 調べるスキルの SKILL.md、references/、scripts/、assets/guide/構成.md
// 書くもの: --out のファイル(ないときは標準出力)
// 終了コード: 0 は、指摘がないか、--out のファイルに書いた。1 は、標準出力に出した指摘がある。2 は中止(引数の誤りか、読めないか、書けない)
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { join, resolve, dirname, extname, basename } from "node:path";
const A = process.argv.slice(2), oi = A.indexOf("--out"), OUT = oi >= 0 ? A[oi + 1] : "", DIR = A.find((a, i) => oi < 0 || (i !== oi && i !== oi + 1));
if (!DIR || (oi >= 0 && !OUT) || A.length !== (oi >= 0 ? 3 : 1) || !existsSync(join(DIR, "SKILL.md"))) { console.error("理由: 引数の数が違うか、渡したパスにファイルがない。渡し方: node scripts/check-structure.mjs <調べるスキルのフォルダ> [--out <指摘の JSON のパス>]\nユーザーが次にすること: 依頼のパスを確かめてから、もう一度実行する。"); process.exit(2); } process.on("uncaughtException", e => { console.error(`理由: 調べられない: ${e.message}。\nユーザーが次にすること: 調べるスキルのフォルダのパスを確かめてから、もう一度実行する。`); process.exit(2); });
const F = [], SEV = { CRITICAL: "重大", HIGH: "重大", MEDIUM: "注意", LOW: "注意", INFO: "参考" }, M = "SKILL.md";
const add = (item, src, dim, ded, file, line, message, fix) => F.push({ check: "check-structure", item, kind: "構造", severity: SEV[src], source_severity: src, dimension: dim, deduction: ded, file, line, message, fix });
const S = readFileSync(join(DIR, M), "utf8").replace(/^\uFEFF/, ""), L = S.split(/\r?\n/), fe = L[0] === "---" ? L.indexOf("---", 1) : -1;
const V = {}, LN = {};
let top = "", blk = false;
for (let i = 1; i < fe; i++) { const s = L[i]; if (!s.trim() || /^\s*#/.test(s) || /^ *\t/.test(s)) continue; if (blk && /^\s/.test(s)) { V[top] += (V[top] ? " " : "") + s.trim(); continue; } blk = false; const m = s.match(/^( *)([^\s:#-][^:]*?)\s*:(?:\s+(.*)|\s*)$/); if (!m) { if (/^\s/.test(s) && top in V) V[top] += " " + s.trim(); continue; } if (m[1].length) continue; top = m[2].replace(/^["']|["']$/g, ""); LN[top] = i + 1; V[top] = (m[3] || "").trim().replace(/^"(.*)"$|^'(.*)'$/, "$1$2"); if (/^[|>][-+]?$/.test(V[top])) { V[top] = ""; blk = true; } }
const desc = (V.description || "").trim(), dl = LN.description || 1;
let fence = "";
const T = L.map((s, i) => { if (i <= fe) return ""; const f = s.match(/^\s*(`{3,}|~{3,})/); if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = ""; return ""; } if (f) { fence = f[1]; return ""; } return s; });
const upto = a => { const j = a.findIndex(s => /^## /.test(s)); return j < 0 ? a : a.slice(0, j); }, has = re => T.some(s => re.test(s)), at = re => Math.max(1, T.findIndex(s => re.test(s)) + 1), ls = d => existsSync(join(DIR, d)) && statSync(join(DIR, d)).isDirectory() ? readdirSync(join(DIR, d)) : null;
const links = t => [...t.matchAll(/!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map(m => m[1]).filter(h => !/^([a-z][a-z0-9+.-]*:|#|\/|~)/i.test(h)).map(h => { try { return decodeURIComponent(h.split("#")[0]); } catch { return h.split("#")[0]; } }).filter(Boolean);
if (!has(/^\s*(-\s*)?目的\s*[:：]/)) add("「目的:」の行", "LOW", "見つけやすさ", 5, M, 1, "本文に「目的:」の行がない。", "全体像の章に「- 目的: <何のために、何をするか>」の行を書く。");
if (desc && !desc.includes("発動する場面は")) add("description の発動する場面", "LOW", "見つけやすさ", 10, M, dl, "description が「発動する場面は」の文を持たない。", "description に「発動する場面は、〜とき。」の文を追加する。");
if (desc && [...desc].length < 20) add("description の短さ", "MEDIUM", "見つけやすさ", 20, M, dl, `description が ${[...desc].length} 字で、20 字より短い。`, "description に、何をするかと発動する場面を追記する。");
if (/あなた|私/.test(desc)) add("description の一人称と二人称", "MEDIUM", "見つけやすさ", 15, M, dl, "description が、使わない語「あなた」「私」「私たち」を持つ。", "description を、スキルを主語にした文にする。");
if (/いろいろ|様々/.test(desc)) add("description の曖昧な語", "MEDIUM", "見つけやすさ", 15, M, dl, "description が、使わない語「いろいろ」「様々」を持つ。", "何を扱うかを、具体的な語で書く。");
if ([...desc].length > 100 && /データ|ファイル|管理する|処理する/.test(desc) && !desc.includes("発動しない場面は")) add("description の広い語", "LOW", "見つけやすさ", 5, M, dl, "description が 100 字を超え、中身の広い語を持つのに、「発動しない場面は」の文を持たない。", "description に「発動しない場面は、〜。」の文を追加する。");
for (const [re, item, sev, dim, ded, msg] of [[/^## 前提ツール\s*$/, "「## 前提ツール」の章", "LOW", "信頼性", 5, "「## 前提ツール」の章がない。"], [/^## できないこと\s*$/, "「## できないこと」の章", "LOW", "信頼性", 5, "「## できないこと」の章がない。"], [/^## 使い方の例\s*$/, "「## 使い方の例」の章", "LOW", "正しさ", 5, "「## 使い方の例」の章がない。"]]) if (!has(re)) add(item, sev, dim, ded, M, 1, msg, `本文に${item}を追加する。`);
const GM = "assets/guide/構成.md", GT = existsSync(join(DIR, GM)) ? (() => { let f2 = ""; return readFileSync(join(DIR, GM), "utf8").split(/\r?\n/).map(s => { const f = s.match(/^\s*(`{3,}|~{3,})/); if (f2) { if (f && f[1][0] === f2[0] && f[1].length >= f2.length) f2 = ""; return ""; } if (f) { f2 = f[1]; return ""; } return s; }); })() : [], SRE = /^## 使用するスクリプト\s*$/, SM = T.some(s => SRE.test(s)) ? M : GT.some(s => SRE.test(s)) ? GM : null, SL = SM === GM ? GT : T, sat = () => Math.max(1, SL.findIndex(s => SRE.test(s)) + 1), sc = ls("scripts"), sec = (re, A = T) => { const j = A.findIndex(s => re.test(s)); return j < 0 ? null : upto(A.slice(j + 1)); }, filled = a => a.filter(s => /^\|/.test(s)).length >= 3 || a.some(s => s.trim() === "なし"); if (!SM) add("「## 使用するスクリプト」の章", "MEDIUM", "正しさ", 10, M, 1, `「## 使用するスクリプト」の章が、SKILL.md にも ${GM} にもない。`, "本文か assets/guide/構成.md に「## 使用するスクリプト」の章を追加する。");
const ps = sec(/^## 前提ツール\s*$/), ss = SM ? sec(SRE, SL) : null, cs = sec(/^## できないこと\s*$/), rows = (ss || []).filter(s => /^\|.*\|\s*$/.test(s));
if (ps && !filled(ps)) add("「## 前提ツール」の章の中身", "LOW", "信頼性", 5, M, at(/^## 前提ツール\s*$/), "「## 前提ツール」の章が、表も「なし」の 1 行も持たない。", "章に、前提ツールの表か、「なし」の 1 行を書く。");
if (ss && !filled(ss)) add("「## 使用するスクリプト」の章の中身", "MEDIUM", "正しさ", 10, SM, sat(), "「## 使用するスクリプト」の章が、表も「なし」の 1 行も持たない。", "章に、使用するスクリプトの表か、「なし」の 1 行を書く。");
const val = k => { const m = (cs || []).map(s => s.match(new RegExp(`^- ${k}\\s*[:：]\\s*(.*)$`))).find(Boolean); return m && !/^(<[^>]*>|TODO|未定|あとで書く)?$/i.test(m[1].trim()); };
if (cs && !(val("扱わない依頼") && val("扱えない入力"))) add("「## できないこと」の章の中身", "LOW", "信頼性", 5, M, at(/^## できないこと\s*$/), "「## できないこと」の章が、値を持つ「- 扱わない依頼:」と「- 扱えない入力:」の 2 行を持たない。", "章に、「- 扱わない依頼: <一覧か「なし」>」と「- 扱えない入力: <一覧か「なし」>」の 2 行を書く。");
if (sc && sc.filter(f => statSync(join(DIR, "scripts", f)).isFile()).length === 0) add("scripts の中身", "MEDIUM", "正しさ", 10, "scripts/", 0, "scripts/ があるのに、スクリプトがない。", "スクリプトを置くか、scripts/ を消す。");
if (sc && ss && filled(ss) && rows.length < 3) add("使用するスクリプトの表", "MEDIUM", "正しさ", 10, SM, sat(), "scripts/ があるのに、「## 使用するスクリプト」の章が表を持たない。", "章に、パス、役割、使う step の列を持つ表を書く。");
if (!/中止|失敗|エラー/.test(S)) add("エラーの扱いの語", "LOW", "信頼性", 10, M, 1, "SKILL.md が、エラーの扱いの語「中止」「失敗」「エラー」のどれも持たない。", "失敗したときに中止する段落を、手順に書く。");
const bz = L.findIndex(s => /活用|促進|シナジー|パラダイム/.test(s));
if (bz >= 0) add("使わない語", "LOW", "効率", 5, M, bz + 1, "SKILL.md が、使わない語「活用」「促進」「シナジー」「パラダイム」のどれかを持つ。", "「使う」のような日常の語に言い換える。");
const ne = L.filter(s => s.trim());
if (ne.length && new Set(ne.map(s => s.trim())).size < ne.length * 0.7) add("行の繰り返し", "LOW", "効率", 10, M, 0, `空でない ${ne.length} 行のうち、違う行が ${new Set(ne.map(s => s.trim())).size} 行で、7 割より少ない。`, "同じ文を 1 か所にまとめ、ほかからはリファレンスを指す。");
const rf = (ls("references") || []).filter(f => !f.startsWith(".")),md = rf.filter(f => extname(f) === ".md" && statSync(join(DIR, "references", f)).isFile());
const SHAPE = f => f === "まとめ.sql" || /\.(schema|つながり)\.json$/.test(f), nd = rf.filter(f => !md.includes(f) && f !== "スキルの構成.html" && !SHAPE(f)),vg = md.filter(f => /^(資料|メモ|その他|一時|\d+)$/.test(basename(f, ".md")));
if (nd.length) add("references の中の文書でないもの", "LOW", "効率", 5, "references/", 0, `references/ が、.md の文書でないもの(${nd.join("、")})を持つ。`, "スクリプトは scripts/ に、出力に使う型は assets/ に移し、references/ は .md の文書だけにする。");
if (vg.length) add("リファレンスのファイル名", "LOW", "効率", 5, "references/", 0, `リファレンスのファイル名(${vg.join("、")})が、主題を表さない。`, "ファイル名を、主題を表す名前にする。");
const docs = [M, ...md.map(f => "references/" + f)], txt = Object.fromEntries(docs.map(p => [p, readFileSync(join(DIR, p), "utf8")]));
const nest = md.filter(f => links(txt["references/" + f]).some(h => /\.md$/i.test(h) && h.toLowerCase() !== "../skill.md"));
if (nest.length) add("リファレンスの参照の深さ", "MEDIUM", "効率", 10, "references/" + nest[0], 0, `リファレンス(${nest.join("、")})が、ほかの .md へのリンクを持ち、SKILL.md から 1 段で届かない。`, "リンク先の中身を SKILL.md から直接指す。");
const unref = rf.filter(f => !SHAPE(f) && !S.includes("references/" + f));
if (unref.length) add("SKILL.md が指さないリファレンス", "MEDIUM", "効率", 10, "references/" + unref[0], 0, `SKILL.md が、references/ の下のファイル(${unref.join("、")})のパスを持たない。`, "SKILL.md の使用するリファレンスの表に、そのファイルのパスを書く。");
if (links(S).some(h => basename(h).toLowerCase() === "readme.md")) add("README.md へのリンク", "MEDIUM", "正しさ", 5, M, 0, "SKILL.md が README.md へのリンクを持ち、人に向けた文書を AI の文脈に入れる。", "README.md へのリンクを消し、AI に要る中身は SKILL.md かリファレンスに書く。");
const dead = docs.flatMap(p => links(txt[p]).filter(h => !existsSync(join(DIR, dirname(p), h)) || !resolve(DIR, dirname(p), h).startsWith(resolve(DIR) + "/")).map(h => `${p} → ${h}`));
if (dead.length) add("相対リンクの先", "HIGH", "正しさ", 15, dead[0].split(" → ")[0], 0, `相対リンクの先が、ないか、スキルのフォルダの外にある(${dead.join("、")})。`, "リンクの先を、同じスキルのフォルダの中の、あるファイルにする。");
const bs = docs.flatMap(p => txt[p].split(/\r?\n/).map((s, i) => [p, i + 1, s])).find(([, , s]) => /(?:scripts|references|assets|tests|\.tools)\\[\p{L}\p{N}_\\.-]+|(?<![\p{L}\p{N}_])[A-Za-z]:\\[\p{L}\p{N}_.-]/u.test(s));
if (bs) add("パスの区切り", "MEDIUM", "正しさ", 10, bs[0], bs[1], "パスの区切りに「\\」を使っている。", "パスの区切りを「/」にする。");
const sf = sc ? [...sc.map(f => "scripts/" + f), ...(ls("scripts/tests") || []).map(f => "scripts/tests/" + f)].filter(p => statSync(join(DIR, p)).isFile()) : [];
const nx = sf.filter(p => !readFileSync(join(DIR, p), "utf8").startsWith("#!") || !(statSync(join(DIR, p)).mode & 0o111));
if (nx.length) add("スクリプトのシェバンと実行権限", "MEDIUM", "正しさ", 10, nx[0], 1, `1 行目のシェバンか実行権限を持たないスクリプトがある(${nx.join("、")})。`, "1 行目に「#!/usr/bin/env node」を置き、実行権限を付ける。");
const tl = ls("scripts/tests") || [], HD = ["目的", "引数", "読むもの", "書くもの", "終了コード"];
const un = sf.filter(p => { const h = readFileSync(join(DIR, p), "utf8").split(/\r?\n/); return HD.some((k, i) => !(h[i + 1] || "").startsWith(`// ${k}: `) || !(h[i + 1] || "").slice(k.length + 5).trim()) || (!p.startsWith("scripts/tests/") && !tl.some(t => t.includes(basename(p, extname(p))))); }).map(p => p.replace(/^scripts\//, ""));
if (un.length) add("スクリプトの頭の説明とテスト", "MEDIUM", "信頼性", 10, "scripts/", 0, `2 行目から 6 行目に頭の説明の 5 行を持たないか、テストを持たないスクリプトがある(${un.join("、")})。`, "スクリプトの 2 行目から 6 行目に「// 目的: 」「// 引数: 」「// 読むもの: 」「// 書くもの: 」「// 終了コード: 」で始まり値を持つ 5 行をこの順に書き、scripts/ の直下のスクリプト 1 本ごとに、名前を含むテストを scripts/tests/ に置く。");
const pi = L.findIndex(s => /^## 前提ツール\s*$/.test(s)), pr = pi < 0 ? [] : upto(L.slice(pi + 1)).filter(s => /^\|/.test(s)).map(s => s.split("|").slice(1, -1).map(c => c.trim().replace(/^`|`$/g, "")));
const hc = pr[0] || [], ci = hc.indexOf("区分"), vi = hc.indexOf("版"), ti = hc.indexOf("ツール");
const up = pr.slice(2).filter(r => r[ci] === "スキルごとのツール" && !/^\d+\.\d+\.\d+([-+][\w.-]+)?$/.test(r[vi] || ""));
if (ci >= 0 && vi >= 0 && up.length) add("部品の版の固定", "MEDIUM", "信頼性", 10, M, pi + 1, `区分「スキルごとのツール」の行の版が「1.2.3」の形に固定されていない(${up.map(r => r[ti]).join("、")})。`, "版を、^ や ~ を付けない 1 つの版にする。");
const ex = readdirSync(DIR).filter(f => !f.startsWith(".") && !["SKILL.md", "guide.html", "references", "scripts", "assets", "samples", "tests", "構成の案.md", "依頼の一覧.md", "LICENSE","LICENSE.txt", "LICENSE.md", "LICENSE.rst", "LICENCE", "LICENCE.txt", "COPYING", "COPYING.txt"].includes(f)), sx = (sc || []).filter(f => !["tests", "決まり", "shared"].includes(f) && !f.startsWith(".") && statSync(join(DIR, "scripts", f)).isDirectory());
if (ex.length || sx.length) add("スキルのフォルダが持つもの", "LOW", "正しさ", 5, ex.length ? ex[0] : "scripts/" + sx[0], 0, `スキルのフォルダが、決まった形の外のもの(${[...ex, ...sx.map(f => "scripts/" + f)].join("、")})を持つ。`, "スキルのフォルダを、SKILL.md、guide.html、references/、scripts/(scripts/tests/ を含む)、assets/、samples/、.tools/ と、ライセンスのファイルだけにする。");
const name = V.name || "";
const metrics = [["SKILL.md の行数", L.length - (L.at(-1) === "" ? 1 : 0), 500, "行"], ["SKILL.md の推定トークン(字数を 4 で割った数)", Math.floor(S.length / 4), 5000, "トークン"], ["SKILL.md の大きさ", Buffer.byteLength(S), 32768, "バイト"], ["SKILL.md の最も長い行の字数", Math.max(0, ...L.map(s => [...s].length)), 2000, "字"], ["description の字数", [...desc].length, 200, "字"], ["name の字数", [...name].length, 5, "字(下限)"]].map(([label, value, limit, unit]) => ({ label, value, limit, unit, over: unit.includes("下限") ? value < limit : value > limit }));
try { const R = JSON.stringify({ script: "check-structure", target: resolve(DIR), status: "済み", findings: F, metrics }, null, 2) + "\n"; if (OUT) { mkdirSync(dirname(OUT), { recursive: true }); writeFileSync(OUT, R); } else process.stdout.write(R); } catch (e) { console.error(`理由: 指摘の JSON を書けない: ${e.message}。\nユーザーが次にすること: 一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。`); process.exit(2); }
process.exitCode = F.length && !OUT ? 1 : 0;
