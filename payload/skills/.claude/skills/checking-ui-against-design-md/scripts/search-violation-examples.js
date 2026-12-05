#!/usr/bin/env node
// DESIGN.md の規則の違反の例から検索の形を作り、画面のファイルの 1 行ごとに当てる(step 5-3)。
// 終了コード 0 正常、2 呼び出しの誤り。
const fs = require("fs");
const { readDesign } = require("./merge-findings.js");

const HEX = /^#[0-9a-f]{3,8}$/i;

function esc(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function valuePattern(value) {
  const tokens = value.trim().split(/\s+/).map((t) => t.replace(/^['"]|['"]$/g, "")).filter((t) => t !== "");
  return tokens.map((t) => {
    if (HEX.test(t)) return "#[0-9A-Fa-f]{3,8}\\b";
    if (/^-?\d+(?:\.\d+)?px$/.test(t)) return `${esc(t.slice(0, -2))}(?:px)?`;
    return esc(t);
  }).join("['\"]?\\s+['\"]?") + "(?![\\w.%-])";
}

function patternsOf(bad) {
  const out = [];
  for (const m of String(bad ?? "").matchAll(/`([^`]+)`/g)) {
    const code = m[1];
    const decls = [...code.matchAll(/(?<![\w-])([a-z][a-z-]*)\s*:\s*([^;]+);?/g)];
    if (decls.length === 0) {
      out.push(new RegExp(code.trim().split(/\s+/).map(esc).join("\\s*"), "i"));
      continue;
    }
    for (const d of decls) {
      const v = valuePattern(d[2]);
      const camel = d[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      out.push(new RegExp(`(?<![\\w-])${esc(d[1])}\\s*:\\s*['"\`]?${v}`, "i"));
      if (camel !== d[1]) out.push(new RegExp(`(?<![\\w-])${esc(camel)}\\s*:\\s*['"\`]?${v}`));
    }
  }
  return out;
}

function search(rules, files) {
  const targets = rules.filter((r) => /コード/.test(r.where)).map((r) => ({ id: r.id, res: patternsOf(r.bad) })).filter((t) => t.res.length > 0);
  const hits = [];
  for (const file of files) {
    fs.readFileSync(file, "utf8").split(/\r?\n/).forEach((text, i) => {
      for (const t of targets) if (t.res.some((re) => re.test(text))) hits.push({ rule_id: t.id, file, line: i + 1, text: text.trim().slice(0, 200) });
    });
  }
  return hits;
}

function parseArgs(argv) {
  const a = { design: null, out: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else a.files.push(argv[i]);
  }
  if (!a.design || !a.out || a.files.length === 0) throw new Error("--design、--out と、画面のファイルが 1 つ以上要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const hits = search(readDesign(a.design), [...new Set(a.files)]);
    fs.writeFileSync(a.out, JSON.stringify(hits, null, 2));
    console.log(`当たった: ${hits.length} 件`);
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { patternsOf, search };
