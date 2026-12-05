#!/usr/bin/env node
// 前の回の json と鍵で突き合わせて、直った、範囲の外、直さないと決めた、規則が消えた、新しく出た、残っているに分け、番号を付ける(step 7-2)。
// 終了コード 0 正常、2 呼び出しの誤り。
const fs = require("fs");
const path = require("path");
const { keyOf, readDesign, toRel } = require("./merge-findings.js");

function readArray(file) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(data)) throw new Error(`${file} が指摘の配列でない`);
  return data;
}

function squash(text) {
  return String(text ?? "").replace(/[ \t\r\n]+/g, " ").trim();
}

function samePath(a, b) {
  const x = String(a).split(path.sep).join("/");
  const y = String(b).split(path.sep).join("/");
  return x === y || x.endsWith("/" + y) || y.endsWith("/" + x);
}

function readNotFix(file) {
  if (!file || !fs.existsSync(file)) return [];
  const rows = [];
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\|\s*`(.*)`\s*\|\s*(.+?)\s*\|\s*(.*?)\s*\|\s*$/);
    if (m) rows.push({ quote: squash(m[1].replace(/\\\|/g, "|")), viewpoint: m[2].trim() });
  }
  return rows;
}

function maxNumber(resultsDir, previous) {
  let max = Math.max(0, ...previous.map((f) => f.number || 0));
  const files = [path.join(resultsDir, "指摘の一覧.json")];
  for (const d of fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir) : []) {
    if (/^調べ直し-\d+$/.test(d)) files.push(path.join(resultsDir, d, "調べ直しの結果.json"));
  }
  for (const f of files) {
    if (fs.existsSync(f)) max = Math.max(max, ...readArray(f).map((x) => x.number || 0));
  }
  return max;
}

function keysOf(f) {
  return Array.isArray(f.match_keys) && f.match_keys.length > 0 ? f.match_keys : [keyOf(f)];
}

function rulesOf(f) {
  return [{ id: f.rule_id, viewpoint: f.rule_viewpoint }, ...(f.related_rules || []).map((r) => ({ id: r.rule_id, viewpoint: r.rule_viewpoint }))];
}

function reasonGone(f, scope) {
  const rules = rulesOf(f);
  if (!rules.some((r) => scope.ruleIds.has(r.id))) return "rule_removed";
  const inRange = "url" in f ? scope.urls.includes(f.url) : scope.checked.some((c) => samePath(c, f.file));
  if (!inRange) return "out_of_range";
  const photoQuote = "url" in f && f.photo_area ? squash(`${f.url} の ${f.photo_area}`) : null;
  const hit = (r) => (photoQuote ? r.quote === photoQuote : r.quote !== "" && squash(f.quote).includes(r.quote));
  const sameRule = (row) => rules.some((x) => row.viewpoint === x.viewpoint || row.viewpoint.startsWith(`${x.id}:`));
  if (scope.notFix.some((row) => hit(row) && sameRule(row))) return "not_fix";
  return "fixed";
}

function compare(previous, current, startNumber, scope) {
  const used = new Set();
  const matched = current.map((g) => {
    const gk = new Set(keysOf(g));
    const p = previous.find((f) => !used.has(f) && keysOf(f).some((k) => gk.has(k)));
    if (p) used.add(p);
    return p || null;
  });
  const gone = { fixed: [], out_of_range: [], not_fix: [], rule_removed: [] };
  for (const f of previous) if (!used.has(f)) gone[reasonGone(f, scope)].push(f);
  let next = startNumber;
  const remaining = [];
  const added = [];
  current.forEach((f, i) => {
    const old = matched[i];
    if (old) remaining.push({ ...f, number: old.number, status: "残っている" });
    else added.push({ ...f, number: ++next, status: "新しく出た" });
  });
  return { ...gone, remaining, new: added };
}

function parseArgs(argv) {
  const a = { previous: null, results: null, out: null, current: null, design: null, notFix: null, root: null, checked: [], urls: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--previous") a.previous = argv[++i];
    else if (argv[i] === "--results") a.results = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--not-fix") a.notFix = argv[++i];
    else if (argv[i] === "--root") a.root = argv[++i];
    else if (argv[i] === "--checked") a.checked.push(argv[++i]);
    else if (argv[i] === "--url") a.urls.push(argv[++i]);
    else a.current = argv[i];
  }
  if (!a.previous || !a.results || !a.out || !a.current || !a.design) throw new Error("--previous、--results、--out、--design と、今の回のまとめた指摘のファイルが要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const root = a.root ? path.resolve(a.root) : null;
    const rel = (list) => list.map((f) => ({ ...f, file: toRel(f.file, root) }));
    const previous = rel(readArray(a.previous));
    const current = rel(readArray(a.current));
    const scope = { ruleIds: new Set(readDesign(a.design).map((r) => r.id)), checked: a.checked, urls: a.urls, notFix: readNotFix(a.notFix) };
    const r = compare(previous, current, maxNumber(a.results, previous), scope);
    fs.writeFileSync(a.out, JSON.stringify(r, null, 2));
    const nums = (list) => list.map((f) => f.number);
    console.log(JSON.stringify({
      fixed: nums(r.fixed),
      out_of_range: nums(r.out_of_range),
      not_fix: nums(r.not_fix),
      rule_removed: nums(r.rule_removed),
      new: nums(r.new),
      remaining: nums(r.remaining),
      remaining_count: r.remaining.length + r.new.length,
    }));
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { compare, maxNumber, readNotFix };
