#!/usr/bin/env node
// 2 人の指摘を鍵でまとめ、1 人だけの印と重さと通し番号を付け、件数を数える(step 6-9)。
// 終了コード 0 正常、2 呼び出しの誤り。
const fs = require("fs");

const WEIGHT_ORDER = ["直す", "できれば直す"];
const SECTIONS = ["Colors", "Typography", "Layout", "Elevation", "Shapes", "Components", "Motion", "Accessibility"];

function squash(text) {
  return String(text ?? "").replace(/[ \t\r\n]+/g, " ").trim();
}

function keyOf(f) {
  if ("url" in f) {
    const widths = (Array.isArray(f.width) ? f.width : [f.width]).slice().sort((a, b) => a - b);
    return JSON.stringify(["screen", f.rule_id, f.url, widths, f.selector, f.selector ? "" : squash(f.photo_area)]);
  }
  return JSON.stringify(["code", f.rule_id, f.file, squash(f.quote), f.occurrence]);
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
      current = { id: rule[1], text: rule[2].trim(), line: i + 1, section, weight: "直す" };
      rules.push(current);
    }
    const w = line.match(/^-\s*重さ:\s*(直す|できれば直す)/);
    if (w && current) current.weight = w[1];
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

function merge(lists, rules) {
  const byKey = new Map();
  let excluded = 0;
  lists.forEach((list, who) => {
    for (const f of list) {
      if (!rules.some((r) => r.id === f.rule_id)) {
        excluded++;
        continue;
      }
      const k = keyOf(f);
      if (!byKey.has(k)) byKey.set(k, { finding: f, who: new Set() });
      byKey.get(k).who.add(who);
    }
  });
  const merged = [...byKey.values()].map(({ finding, who }) => {
    const rule = rules.find((r) => r.id === finding.rule_id);
    return { ...finding, rule_line: rule.line, rule_viewpoint: `${rule.id}: ${rule.text}`, weight: rule.weight, single: who.size < 2, section: rule.section };
  });
  merged.sort((a, b) =>
    WEIGHT_ORDER.indexOf(a.weight) - WEIGHT_ORDER.indexOf(b.weight) ||
    sectionOrder(a.section) - sectionOrder(b.section) ||
    ruleNumber(a.rule_id) - ruleNumber(b.rule_id) ||
    a.file.localeCompare(b.file) ||
    a.line - b.line);
  const counts = { total: merged.length, excluded, by_weight: {}, by_section: {} };
  for (const w of WEIGHT_ORDER) counts.by_weight[w] = 0;
  const findings = merged.map((f, i) => {
    const { section, ...rest } = f;
    counts.by_weight[f.weight]++;
    counts.by_section[section] = (counts.by_section[section] || 0) + 1;
    return { number: i + 1, ...rest };
  });
  return { findings, counts };
}

function parseArgs(argv) {
  const a = { design: null, out: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else a.files.push(argv[i]);
  }
  if (!a.design || !a.out || a.files.length === 0) throw new Error("--design、--out と、照合者の返り値のファイルが 1 つ以上要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const rules = readDesign(a.design);
    const lists = [...new Set(a.files)].map((f) => {
      const data = JSON.parse(fs.readFileSync(f, "utf8"));
      if (!Array.isArray(data)) throw new Error(`${f} が指摘の配列でない`);
      return data;
    });
    const { findings, counts } = merge(lists, rules);
    fs.writeFileSync(a.out, JSON.stringify(findings, null, 2));
    console.log(JSON.stringify(counts));
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { keyOf, readDesign, merge };
