#!/usr/bin/env node
const fs = require("fs");
if (process.argv.length < 4) { console.error("使い方: node select-findings.js <直す対象の json のパス> <返事の文> [<勧める案を読む md のパス> ...]"); process.exit(2); }
const [jsonPath, reply, ...mdPaths] = process.argv.slice(2);
let list;
try { list = JSON.parse(fs.readFileSync(jsonPath, "utf8")); } catch { console.error(`json を読めない: ${jsonPath}`); process.exit(2); }
if (!Array.isArray(list) || list.some((e) => !e || !Number.isInteger(e.number))) { console.error(`json が番号を持つ指摘の配列でない: ${jsonPath}`); process.exit(2); }
const rec = {};
for (const p of mdPaths) {
  let md;
  try { md = fs.readFileSync(p, "utf8").normalize("NFKC"); } catch { console.error(`md を読めない: ${p}`); process.exit(2); }
  let inSection = false, cur = null;
  for (const line of md.split(/\r?\n/)) { if (/^## /.test(line)) inSection = /^## 決めてもらうこと/.test(line); else if (inSection && /^\*\*(\d+)\./.test(line)) cur = Number(line.match(/^\*\*(\d+)\./)[1]); else if (inSection && cur !== null && /勧める案と理由:\s*案\s*(\d+)/.test(line)) rec[cur] = Number(line.match(/勧める案と理由:\s*案\s*(\d+)/)[1]); }
}
const byNumber = new Map(list.map((e) => [e.number, e]));
const nums = (s) => [...s.matchAll(/(\d+)(?:\s*[~〜-]\s*(\d+))?/g)].flatMap((m) => (m[2] ? Array.from({ length: Math.max(0, m[2] - m[1] + 1) }, (_, i) => Number(m[1]) + i) : [Number(m[1])]));
const fix = new Set(), skip = new Map(), plans = {}, bad = [];
let all = false, useRec = false, allPlan = null;
for (const raw of reply.normalize("NFKC").match(/(?:\([^)]*\)|[^。\n(])+/g) || []) {
  let s = raw.trim().replace(/(\d+)\s*は?\s*案\s*(\d+)/g, (_, n, k) => { plans[n] = Number(k); fix.add(Number(n)); return ""; });
  s = s.replace(/決めて[^\d。]*?案\s*(\d+)\s*で?/g, (_, k) => { allPlan = Number(k); return ""; }).replace(/(?:決めて[^。]*?)?(?:勧める|おすすめ|お勧め|推奨)\s*の?\s*案\s*で?/g, () => { useRec = true; return ""; });
  const no = s.match(/^(.*?)直さない\s*(?:\(([^)]*)\))?/);
  if (/全部|すべて|全て/.test(no ? no[1] : s) && /直/.test(s)) all = true;
  if (no) { const cut = no[1].lastIndexOf("直"); nums(no[1].slice(0, cut + 1)).forEach((n) => fix.add(n)); nums(no[1].slice(cut + 1)).forEach((n) => skip.set(n, (no[2] || "").trim())); }
  else if (/直/.test(s) || /^[\d\s、,~〜-]+$/.test(s)) nums(s).forEach((n) => fix.add(n));
  else if (/\d/.test(s)) bad.push(s);
}
if (!all && fix.size === 0 && skip.size === 0 && bad.length === 0) bad.push(reply);
if (all) list.forEach((e) => fix.add(e.number));
skip.forEach((_, n) => fix.delete(n));
const noRec = [];
for (const n of fix) { const e = byNumber.get(n); if (!e || e.decision_needed !== true || !Array.isArray(e.fix_after) || plans[n] !== undefined) continue; if (allPlan !== null) plans[n] = allPlan; else if (useRec && rec[n] >= 1 && rec[n] <= e.fix_after.length) plans[n] = rec[n]; else if (useRec) { plans[n] = 1; noRec.push(n); } }
const unknown = [...new Set([...fix, ...skip.keys(), ...Object.keys(plans).map(Number)])].filter((n) => !byNumber.has(n)).sort((a, b) => a - b);
for (const [n, k] of Object.entries(plans)) { const e = byNumber.get(Number(n)); if (e && fix.has(Number(n)) && (!Array.isArray(e.fix_after) || k < 1 || k > e.fix_after.length)) bad.push(`${n} は案 ${k}`); }
if (unknown.length) console.log(`一覧にない番号: ${unknown.join("、")}`);
if (bad.length) console.log(`読み取れない返事: ${bad.join("、")}`);
if (unknown.length || bad.length) process.exit(1);
const rank = (n) => (byNumber.get(n).weight === "直す" ? 0 : 1);
const out = { fix: [...fix].sort((a, b) => rank(a) - rank(b) || a - b), skip: [...skip].sort((a, b) => a[0] - b[0]).map(([number, reason]) => ({ number, reason })), plans: Object.fromEntries(Object.entries(plans).filter(([n]) => fix.has(Number(n)))) };
if (useRec) out.no_recommended = noRec.sort((a, b) => a - b);
console.log(JSON.stringify(out));
