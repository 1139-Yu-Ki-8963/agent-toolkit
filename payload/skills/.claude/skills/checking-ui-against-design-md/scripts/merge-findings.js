#!/usr/bin/env node
// 照合者の指摘をまとめ、1 人だけの印と重さと通し番号を付け、件数を数える(step 6-9)。
// 終了コード 0 正常、2 呼び出しの誤り。
const fs = require("fs");
const path = require("path");
const { problemOf, squash, optionsOf, undefinedVars, optionKey, duplicates } = require("./check-findings.js");

const WEIGHT_ORDER = ["直す", "できれば直す"];
const SECTIONS = ["Colors", "Typography", "Layout", "Elevation", "Shapes", "Components", "Motion", "Accessibility"];

function keyOf(f) {
  if ("url" in f) {
    const widths = (Array.isArray(f.width) ? f.width : [f.width]).slice().sort((a, b) => a - b);
    return JSON.stringify(["screen", f.rule_id, f.url, widths, f.selector, f.selector ? "" : squash(f.photo_area)]);
  }
  if (f.kind === "insert") return JSON.stringify(["insert", f.rule_id, f.file, f.insert_after]);
  return JSON.stringify(["code", f.rule_id, f.file, squash(f.quote), f.occurrence]);
}

function reindent(option, before) {
  const text = String(option ?? "");
  if (squash(before) === "" || squash(text) === "") return text;
  const indent = String(before).split(/\r?\n/)[0].match(/^[ \t]*/)[0];
  const lines = text.split(/\r?\n/);
  const widths = lines.filter((l) => l.trim() !== "").map((l) => l.match(/^[ \t]*/)[0].length);
  const cut = Math.min(...widths);
  return lines.map((l) => (l.trim() === "" ? "" : indent + l.slice(cut))).join("\n");
}

function sameTarget(a, b) {
  return squash(a.fix_before) === squash(b.fix_before) && (a.insert_after ?? "") === (b.insert_after ?? "");
}

function readDesign(designPath) {
  const rules = [];
  let section = "";
  let current = null;
  fs.readFileSync(designPath, "utf8").split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    const sec = line.match(/^##\s+(.+)$/);
    if (sec) {
      section = sec[1].trim().split(/\s+/)[0];
      current = null;
    }
    const rule = line.match(/^###\s+(\S+-\d+):\s*(.+)$/);
    if (rule && rule[2].trim() === "(消した規則)") current = null;
    else if (rule) {
      current = { id: rule[1], text: rule[2].trim(), line: i + 1, section, weight: "直す", where: "コードと画面", bad: "" };
      rules.push(current);
    }
    const w = line.match(/^-\s*重さ:\s*(直す|できれば直す)/);
    if (w && current) current.weight = w[1];
    const where = line.match(/^-\s*確かめる場所:\s*(.+)$/);
    if (where && current) current.where = where[1].trim();
    const bad = line.match(/^-\s*違反の例:\s*(.+)$/);
    if (bad && current) current.bad = bad[1];
  });
  return rules;
}

function sectionOrder(section) {
  const i = SECTIONS.indexOf(section);
  return i < 0 ? SECTIONS.length : i;
}

function ruleNumber(id) {
  return Number(String(id).split("-").pop()) || 0;
}

function toRel(file, root) {
  const f = String(file ?? "");
  if (!root || !f || !path.isAbsolute(f)) return f.split(path.sep).join("/");
  const r = path.relative(root, f);
  if (r.startsWith("..") || path.isAbsolute(r)) return f.split(path.sep).join("/");
  return r.split(path.sep).join("/");
}

function lineCount(text) {
  return String(text ?? "").split(/\r?\n/).length;
}

function readLines(full, cache) {
  if (!cache.has(full)) cache.set(full, fs.existsSync(full) && fs.statSync(full).isFile() ? fs.readFileSync(full, "utf8").split(/\r?\n/) : null);
  return cache.get(full);
}

function fullPath(f, root) {
  return path.isAbsolute(f.file) ? f.file : path.join(root || "", f.file);
}

function spanOf(f, root, cache) {
  let start = f.line;
  let end = f.line + lineCount(f.quote) - 1;
  if (!f.file || squash(f.fix_before) === "") return [start, end];
  const lines = readLines(fullPath(f, root), cache);
  if (!lines) return [start, end];
  const k = lineCount(f.fix_before);
  const want = squash(f.fix_before);
  let best = -1;
  for (let s = 0; s + k <= lines.length; s++) {
    if (!squash(lines.slice(s, s + k).join("\n")).includes(want)) continue;
    if (best < 0 || Math.abs(s + 1 - f.line) < Math.abs(best + 1 - f.line)) best = s;
  }
  if (best >= 0) {
    start = Math.min(start, best + 1);
    end = Math.max(end, best + k);
  }
  return [start, end];
}

function objectBlocks(lines) {
  const stack = [];
  return lines.map((text, i) => {
    for (let c = 0; c < text.length; c++) {
      if (text[c] === "{") stack.push({ line: i + 1, object: /([=(:{,[]|return)\s*$/.test(text.slice(0, c)) });
      else if (text[c] === "}") stack.pop();
    }
    const top = stack[stack.length - 1];
    return top && top.object ? top.line : null;
  });
}

function blockOf(f, span, root, cache) {
  if (!f.file || "url" in f) return null;
  const full = fullPath(f, root);
  const key = `blocks:${full}`;
  if (!cache.has(key)) {
    const lines = readLines(full, cache);
    cache.set(key, lines ? objectBlocks(lines) : null);
  }
  const blocks = cache.get(key);
  return blocks && span[0] >= 1 ? blocks[span[0] - 1] ?? null : null;
}

function isInsertion(f, options) {
  const before = squash(f.fix_before);
  return before !== "" && options.length > 0 && options.every((o) => squash(o) !== before && squash(o).includes(before));
}

function groups(items, same) {
  const parent = items.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) if (same(items[i], items[j])) parent[find(i)] = find(j);
  }
  const out = new Map();
  items.forEach((x, i) => {
    const r = find(i);
    if (!out.has(r)) out.set(r, []);
    out.get(r).push(x);
  });
  return [...out.values()];
}

function overlap(a, b) {
  return a.span[0] <= b.span[1] && b.span[0] <= a.span[1];
}

function isScreen(f) {
  return "url" in f;
}

function widthsOf(f) {
  return Array.isArray(f.width) ? f.width : [f.width];
}

function selectorsOf(f) {
  return String(f.selector ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "");
}

function samePlaceOnScreen(a, b) {
  if (a.url !== b.url || !widthsOf(a).some((w) => widthsOf(b).includes(w))) return false;
  const sa = selectorsOf(a);
  const sb = selectorsOf(b);
  if (sa.length > 0 && sb.length > 0) return sa.some((x) => sb.includes(x));
  return sa.length === 0 && sb.length === 0 && squash(a.photo_area) === squash(b.photo_area);
}

function unionList(values) {
  return [...new Set(values)];
}

function combine(members) {
  const withOptions = members.filter((m) => m.options.length > 0);
  const who = new Set(members.flatMap((m) => [...m.who]));
  const keys = unionList(members.map((m) => m.key));
  const span = [Math.min(...members.map((m) => m.span[0])), Math.max(...members.map((m) => m.span[1]))];
  if (withOptions.length === 0) return { dropped: true, members, who, keys, span };
  const size = (m) => (isScreen(m.f) ? selectorsOf(m.f).length : m.span[1] - m.span[0]);
  const rep = withOptions.reduce((a, b) => (size(b) > size(a) ? b : a));
  const seen = new Set();
  const options = [];
  const sources = [];
  for (const m of [rep, ...withOptions.filter((x) => x !== rep)]) {
    if (!sameTarget(m.f, rep.f)) continue;
    for (const o of m.options) {
      if (seen.has(optionKey(o))) continue;
      seen.add(optionKey(o));
      options.push(o);
      if (!sources.includes(m)) sources.push(m);
    }
  }
  let reason = rep.f.fix_reason;
  if (sources.length !== 1 || optionsOf(sources[0].f).length !== options.length) {
    reason = `直し方の案は ${options.length} つとする(照合者の案を合わせた)。${unionList(sources.map((m) => squash(m.f.fix_reason))).join(" ")}`;
  } else {
    reason = sources[0].f.fix_reason;
  }
  const f = { ...rep.f, fix_reason: reason };
  if (isScreen(rep.f)) {
    const screens = members.map((m) => m.f);
    const selectors = unionList(screens.flatMap(selectorsOf));
    const widths = unionList(screens.flatMap(widthsOf)).sort((a, b) => a - b);
    const photos = unionList(screens.flatMap((x) => (Array.isArray(x.photo) ? x.photo : [x.photo])));
    f.selector = selectors.length > 0 ? selectors.join(", ") : rep.f.selector;
    f.width = widths.length > 1 ? widths : widths[0];
    f.photo = photos.length > 1 ? photos : photos[0];
  }
  const checked = unionList(members.flatMap((m) => m.f.checked_by || []));
  if (checked.length > 0) f.checked_by = checked;
  return { dropped: false, members, rep: { ...rep, f }, options, who, keys, span };
}

function merge(lists, rules, opts = {}) {
  const byId = new Map(rules.map((r) => [r.id, r]));
  const cache = new Map();
  let excluded = 0;
  const items = [];
  for (const { who, list } of lists) {
    for (const raw of list) {
      if (!byId.has(raw.rule_id)) {
        excluded++;
        continue;
      }
      const f = { ...raw, file: toRel(raw.file, opts.root) };
      const undef = [];
      const options = optionsOf(f).map((o) => (f.kind === "insert" ? o : reindent(o, f.fix_before))).filter((o) => {
        if (!opts.defined) return true;
        const u = undefinedVars(o, opts.defined);
        undef.push(...u);
        return u.length === 0;
      });
      const span = isScreen(f) ? [f.line, f.line] : spanOf(f, opts.root, cache);
      const block = blockOf(f, span, opts.root, cache);
      items.push({ f, who: new Set([who]), options, undef, span, block, key: keyOf(f) });
    }
  }
  const sameRule = (a, b) => {
    if (a.f.rule_id !== b.f.rule_id || isScreen(a.f) !== isScreen(b.f)) return false;
    if (a.key === b.key) return true;
    if (isScreen(a.f)) return samePlaceOnScreen(a.f, b.f);
    if (a.f.file !== b.f.file) return false;
    if (overlap(a, b)) return true;
    return a.block !== null && a.block === b.block && isInsertion(a.f, a.options) && isInsertion(b.f, b.options);
  };
  const clusters = groups(items, sameRule).map(combine);
  const dropped = clusters.filter((c) => c.dropped).map((c) => ({
    rule_id: c.members[0].f.rule_id, file: c.members[0].f.file, line: c.members[0].f.line, problem: c.members[0].f.problem,
    undefined_vars: unionList(c.members.flatMap((m) => m.undef)),
  }));
  const kept = clusters.filter((c) => !c.dropped);
  const optionSet = (c) => JSON.stringify(c.options.map(optionKey).sort());
  const sameFix = (a, b) => isScreen(a.rep.f) === isScreen(b.rep.f) && optionSet(a) === optionSet(b) &&
    (isScreen(a.rep.f) ? samePlaceOnScreen(a.rep.f, b.rep.f) : a.rep.f.file === b.rep.f.file && overlap(a, b));
  const sameBefore = (a, b) => !isScreen(a.rep.f) && !isScreen(b.rep.f) && a.rep.f.file === b.rep.f.file &&
    squash(a.rep.f.fix_before) !== "" && sameTarget(a.rep.f, b.rep.f) && overlap(a, b);
  const ruleOrder = (c) => [sectionOrder(byId.get(c.rep.f.rule_id).section), ruleNumber(c.rep.f.rule_id)];
  const merged = groups(kept, (a, b) => sameFix(a, b) || sameBefore(a, b)).map((group) => {
    group.sort((a, b) => ruleOrder(a)[0] - ruleOrder(b)[0] || ruleOrder(a)[1] - ruleOrder(b)[1]);
    const main = group[0];
    const seen = new Set();
    const options = [];
    for (const c of group) {
      for (const o of c.options) {
        if (seen.has(optionKey(o))) continue;
        seen.add(optionKey(o));
        options.push(o);
      }
    }
    let reason = main.rep.f.fix_reason;
    if (options.length !== main.options.length) {
      reason = `直し方の案は ${options.length} つとする(同じ箇所のほかの規則の案を合わせた)。${unionList(group.map((c) => squash(c.rep.f.fix_reason))).join(" ")}`;
    }
    const rule = byId.get(main.rep.f.rule_id);
    const related = [];
    for (const c of group.slice(1)) {
      const r = byId.get(c.rep.f.rule_id);
      if (r.id === rule.id || related.some((x) => x.rule_id === r.id)) continue;
      related.push({ rule_id: r.id, rule_line: r.line, rule_viewpoint: `${r.id}: ${r.text}`, rule_quote: c.rep.f.rule_quote, weight: r.weight });
    }
    const weights = [rule.weight, ...related.map((r) => r.weight)];
    const weight = WEIGHT_ORDER.find((w) => weights.includes(w));
    const who = new Set(group.flatMap((c) => [...c.who]));
    const span = [Math.min(...group.map((c) => c.span[0])), Math.max(...group.map((c) => c.span[1]))];
    const checked = unionList(group.flatMap((c) => c.rep.f.checked_by || []));
    const finding = {
      ...main.rep.f,
      fix_reason: reason,
      fix_after: options.length > 1 ? options : options[0],
      decision_needed: options.length > 1,
      rule_line: rule.line,
      rule_viewpoint: `${rule.id}: ${rule.text}`,
      weight,
      single: who.size < 2,
      line_end: isScreen(main.rep.f) ? main.rep.f.line : span[1],
      match_keys: unionList(group.flatMap((c) => c.keys)),
      section: rule.section,
    };
    if (checked.length > 0) finding.checked_by = checked;
    if (related.length > 0) finding.related_rules = related;
    return finding;
  });
  merged.sort((a, b) =>
    WEIGHT_ORDER.indexOf(a.weight) - WEIGHT_ORDER.indexOf(b.weight) ||
    sectionOrder(a.section) - sectionOrder(b.section) ||
    ruleNumber(a.rule_id) - ruleNumber(b.rule_id) ||
    a.file.localeCompare(b.file) ||
    a.line - b.line);
  const counts = { total: merged.length, excluded, dropped: dropped.length, by_weight: {}, by_section: {} };
  for (const w of WEIGHT_ORDER) counts.by_weight[w] = 0;
  const findings = merged.map((f, i) => {
    const { section, ...rest } = f;
    counts.by_weight[f.weight]++;
    counts.by_section[section] = (counts.by_section[section] || 0) + 1;
    return { number: i + 1, ...rest };
  });
  const samePlace = (a, b) => (isScreen(a) !== isScreen(b) ? false : isScreen(a) ? samePlaceOnScreen(a, b) : a.file === b.file && a.line <= b.line_end && b.line <= a.line_end);
  for (const f of findings) {
    const others = findings.filter((g) => g !== f && samePlace(f, g)).map((g) => g.number);
    if (others.length > 0) f.same_place_numbers = others;
  }
  for (const f of findings) {
    const p = problemOf(f);
    if (p) throw new Error(`まとめた ${f.number} 件目の ${p}`);
  }
  const d = duplicates(findings);
  if (d.length > 0) throw new Error(`同じ直しの指摘が 2 件ある(番号 ${d.map((x) => x.join(" と ")).join("、")})`);
  return { findings, counts, dropped };
}

function whoOf(file, index) {
  const m = path.basename(file).match(/-(\d+)\.json$/);
  return m ? m[1] : `file-${index + 1}`;
}

function parseArgs(argv) {
  const a = { design: null, out: null, root: null, cssVars: null, dropped: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else if (argv[i] === "--root") a.root = argv[++i];
    else if (argv[i] === "--css-vars") a.cssVars = argv[++i];
    else if (argv[i] === "--dropped") a.dropped = argv[++i];
    else a.files.push(argv[i]);
  }
  if (!a.design || !a.out || a.files.length === 0) throw new Error("--design、--out と、照合者の返り値のファイルが 1 つ以上要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const rules = readDesign(a.design);
    let defined = null;
    if (a.cssVars) {
      const data = JSON.parse(fs.readFileSync(a.cssVars, "utf8"));
      if (!data || typeof data.vars !== "object" || data.vars === null) throw new Error(`${a.cssVars} が CSS の変数の一覧の形でない`);
      defined = new Set(Object.keys(data.vars));
    }
    const lists = [...new Set(a.files)].map((f, i) => {
      const data = JSON.parse(fs.readFileSync(f, "utf8"));
      if (!Array.isArray(data)) throw new Error(`${f} が指摘の配列でない`);
      return { who: whoOf(f, i), list: data };
    });
    const root = a.root ? path.resolve(a.root) : null;
    const { findings, counts, dropped } = merge(lists, rules, { root, defined });
    fs.writeFileSync(a.out, JSON.stringify(findings, null, 2));
    if (a.dropped) fs.writeFileSync(a.dropped, JSON.stringify(dropped, null, 2));
    console.log(JSON.stringify(counts));
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { keyOf, readDesign, merge, toRel, spanOf, objectBlocks, reindent };
