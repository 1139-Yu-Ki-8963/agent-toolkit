#!/usr/bin/env node
const fs = require("fs");
const args = process.argv.slice(2), write = args.includes("--write"), [filePath, editsPath] = args.filter((a) => a !== "--write");
if (!filePath || !editsPath || args.length !== (write ? 3 : 2)) { console.error("使い方: node apply-fixes.js <画面のファイルのパス> <直しの組の json のパス> [--write]"); process.exit(2); }
let text, edits;
try { text = fs.readFileSync(filePath, "utf8"); edits = JSON.parse(fs.readFileSync(editsPath, "utf8")); } catch { console.error(`読めない: ${filePath} か ${editsPath}`); process.exit(2); }
const isInsert = (e) => e.kind === "insert";
const okEdit = (e) => e && Array.isArray(e.numbers) && e.numbers.length > 0 && e.numbers.every(Number.isInteger) && [undefined, "replace", "insert"].includes(e.kind) && typeof e.after === "string" && (isInsert(e) ? e.after.trim() !== "" && typeof e.insert_after === "string" : typeof e.quote === "string" && typeof e.before === "string" && e.quote !== "" && e.before !== "" && Number.isInteger(e.occurrence) && e.occurrence >= 1);
if (!Array.isArray(edits) || !edits.every(okEdit)) { console.error(`直しの組の配列でない: ${editsPath}`); process.exit(2); }
const lineAt = (s, i) => s.slice(0, i).split("\n").length;
const nth = (s, q, k) => { let i = -1; for (let c = 0; c < k; c++) { i = s.indexOf(q, i + 1); if (i < 0) return -1; } return i; };
const spans = (s, q) => { const r = []; for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + 1)) r.push(i); return r; };
const strip = (s) => { const map = []; let n = "", head = true; for (let i = 0; i < s.length; i++) { if (head && (s[i] === " " || s[i] === "\t")) continue; head = s[i] === "\n"; n += s[i]; map.push(i); } map.push(s.length); return { n, map }; };
const norm = strip(text);
const indentOf = (i) => /^[ \t]*/.exec(text.slice(text.lastIndexOf("\n", i - 1) + 1))[0];
const reindent = (after, ind) => { const ws = after.split("\n").filter((l, k) => k > 0 && l.trim() !== "").map((l) => /^[ \t]*/.exec(l)[0]).sort((a, b) => a.length - b.length); const a0 = /^[ \t]+/.test(after) ? /^[ \t]*/.exec(after)[0] : ws[0] || ""; return after.split("\n").map((l, k) => (k === 0 ? l.trimStart() : l.trim() === "" ? "" : l.startsWith(a0) ? ind + l.slice(a0.length) : ind + l.trimStart())).join("\n"); };
const locate = (e) => { const q = nth(text, e.quote, e.occurrence); const b = q < 0 ? undefined : spans(text, e.before).find((i) => i < q + e.quote.length && q < i + e.before.length); if (b !== undefined) return { start: b, end: b + e.before.length, put: e.after, lead: 0 }; const nb = strip(e.before).n, hits = nb === "" ? [] : spans(norm.n, nb); if (hits.length !== 1) return null; const start = norm.map[hits[0]], end = norm.map[hits[0] + nb.length - 1] + 1; return { start, end, put: reindent(e.after, indentOf(start)), lead: 0 }; };
const locInsert = (e) => { const body = e.after.endsWith("\n") ? e.after : e.after + "\n"; let at = text.length; if (e.insert_after.trim() !== "") { const ends = []; let p = 0; for (const l of text.split("\n")) { if (l.trim() === e.insert_after.trim()) ends.push(p + l.length); p += l.length + 1; } if (ends.length !== 1) return null; at = Math.min(ends[0] + 1, text.length); } const lead = at === 0 || text[at - 1] === "\n" ? "" : "\n"; return { start: at, end: at, put: lead + body, lead: lead.length }; };
const has = (s) => text.includes(s) || (strip(s).n.trim() !== "" && norm.n.includes(strip(s).n));
const found = edits.map((e, idx) => { const at = isInsert(e) ? (has(e.after) ? null : locInsert(e)) : locate(e); return at ? { e, idx, status: "書く", ...at } : { e, idx, status: has(e.after) ? "変更なし" : "ない" }; });
const conflicts = [];
const live = found.filter((f) => f.status === "書く").sort((a, b) => a.start - b.start || a.end - b.end || a.idx - b.idx);
for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length && live[j].start < live[i].end; j++) conflicts.push({ kind: live[i].start === live[j].start && live[i].end === live[j].end ? "同じ前の文" : "重なる前の文", numbers: [...live[i].e.numbers, ...live[j].e.numbers], line: lineAt(text, live[i].start) });
let out = text;
for (const f of [...live].reverse()) out = out.slice(0, f.start) + f.put + out.slice(f.end);
let delta = 0;
const regions = live.map((f) => { const s = f.start + delta; delta += f.put.length - (f.end - f.start); f.after_at = s + f.lead; return { s: s + f.lead, t: s + f.put.length, numbers: f.e.numbers }; });
const blocks = [], stack = [];
for (let i = 0; i < out.length; i++) {
  const c = out[i], top = stack[stack.length - 1];
  if (c === "/" && out[i + 1] === "/") { i = out.indexOf("\n", i); if (i < 0) break; continue; }
  if (c === "/" && out[i + 1] === "*") { i = out.indexOf("*/", i + 2); if (i < 0) break; i++; continue; }
  if (top && top.brace && top.expectKey && /[\w$'"]/.test(c)) { const m = /^(?:([A-Za-z_$][\w$]*)|'([^'\n]*)'|"([^"\n]*)")\s*:(?!:)/.exec(out.slice(i, i + 200)); top.expectKey = false; if (m) { top.keys.push({ name: m[1] ?? m[2] ?? m[3], pos: i }); i += m[0].length - 1; continue; } }
  if (c === "'" || c === '"' || c === "`") { let j = i + 1; while (j < out.length && out[j] !== c && (c === "`" || out[j] !== "\n")) j += out[j] === "\\" ? 2 : 1; i = j; continue; }
  if (c === "{" || c === "(" || c === "[") { stack.push({ brace: c === "{", expectKey: c === "{", keys: [] }); continue; }
  if (c === "}" || c === ")" || c === "]") { const f = stack.pop(); if (f && f.brace) blocks.push(f.keys); continue; }
  if (top && top.brace && (c === "," || c === ";")) { top.expectKey = true; continue; }
  if (top && !/\s/.test(c)) top.expectKey = false;
}
const inRegion = (p) => regions.filter((r) => r.s <= p && p < r.t);
if (/\.(?:[cm]?[jt]sx?)$/.test(filePath)) for (const keys of blocks) {
  const byName = new Map();
  keys.forEach((k) => byName.set(k.name, [...(byName.get(k.name) || []), k.pos]));
  for (const [name, ps] of byName) { const hit = ps.flatMap(inRegion); if (ps.length > 1 && hit.length) conflicts.push({ kind: "同じキー", key: name, numbers: [...new Set(hit.flatMap((r) => r.numbers))], line: lineAt(out, ps[0]) }); }
}
const missing = found.some((f) => f.status === "ない");
const canWrite = write && !conflicts.length && !missing && live.length > 0;
if (canWrite) fs.writeFileSync(filePath, out);
console.log(JSON.stringify({ edits: found.map((f) => ({ numbers: f.e.numbers, kind: isInsert(f.e) ? "insert" : "replace", status: f.status, line: f.start === undefined ? 0 : lineAt(text, f.start), line_after: f.after_at === undefined ? 0 : lineAt(out, f.after_at) })), conflicts, written: canWrite }));
process.exit(conflicts.length || missing ? 1 : 0);
