#!/usr/bin/env node
// DESIGN.md の下書きの front matter のトークンが、既にある DESIGN.md とルールの文書の値を変えずに足されたかを確かめる(step 4-14)。
// 終了コード 0 違反なし、1 違反あり、2 呼び出しの誤り。
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { createRequire } = require("module");

const GROUPS = ["colors", "typography", "rounded", "spacing"];
const TYPO_KEYS = ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing"];

function frontMatterText(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== "---") return "";
  const end = lines.indexOf("---", 1);
  return end > 0 ? lines.slice(1, end).join("\n") : "";
}

function fillTypography(state, frontMatter) {
  const raw = frontMatter && frontMatter.typography;
  if (!raw || typeof raw !== "object") return state;
  for (const [name, t] of state.typography) {
    const r = raw[name];
    if (!r || typeof r !== "object") continue;
    for (const k of TYPO_KEYS) if (t[k] === undefined && r[k] !== undefined) t[k] = r[k];
  }
  return state;
}

function norm(v) {
  if (v && typeof v === "object") {
    if (v.type === "color") return `color:${v.hex.toLowerCase()}`;
    if (v.type === "dimension") return `dimension:${v.value}${v.unit}`;
    if (v.type === "typography") {
      return `typography:${TYPO_KEYS.map((k) => `${k}=${norm(v[k])}`).join(",")}`;
    }
  }
  return `raw:${String(v)}`;
}

function componentMap(state) {
  const out = new Map();
  for (const [name, c] of state.components) {
    out.set(name, new Map([...c.properties].map(([k, v]) => [k, norm(v)])));
  }
  return out;
}

function tokenMap(state, group) {
  const out = new Map();
  for (const [name, v] of state[group]) out.set(name, norm(v));
  return out;
}

function sameProps(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

function keptLines(text) {
  return String(text || "").split("\n").filter((l) => l.startsWith("- 採らなかった決まり:"));
}

function check(draft, existing, rules, draftText = "") {
  const v = [];
  const kept = keptLines(draftText);
  for (const rule of rules) {
    for (const g of GROUPS) {
      const values = new Set(tokenMap(draft, g).values());
      for (const [name, val] of tokenMap(rule, g)) {
        if (values.has(val)) continue;
        if (kept.some((l) => l.includes(`${g}.${name}`))) continue;
        v.push({ kind: "ルールの文書のトークンの値がない", path: `${g}.${name}` });
      }
    }
  }
  const dc = componentMap(draft);
  const ec = existing ? componentMap(existing) : new Map();
  for (const [name, props] of ec) {
    const d = dc.get(name);
    if (!d) v.push({ kind: "既にある部品がない", path: `components.${name}` });
    else if (!sameProps(props, d)) v.push({ kind: "既にある部品の値が変わった", path: `components.${name}` });
  }
  for (const rule of rules) {
    for (const [name, props] of componentMap(rule)) {
      if (ec.has(name)) continue;
      if (!dc.has(name)) v.push({ kind: "ルールの文書の部品を足していない", path: `components.${name}` });
      else if (!sameProps(props, dc.get(name))) v.push({ kind: "足した部品の値がルールの文書と違う", path: `components.${name}` });
    }
  }
  if (existing) {
    for (const g of GROUPS) {
      const et = tokenMap(existing, g);
      const byValue = new Map([...et].map(([n, val]) => [val, n]));
      for (const [name, val] of tokenMap(draft, g)) {
        if (et.has(name)) {
          if (et.get(name) !== val) v.push({ kind: "既にあるトークンの値が変わった", path: `${g}.${name}` });
        } else if (byValue.has(val)) {
          v.push({ kind: "既にあるトークンと同じ値の新しい名前", path: `${g}.${name}`, existing: `${g}.${byValue.get(val)}` });
        }
      }
    }
  }
  return v;
}

async function loadState(lintModule, yaml, file) {
  const text = fs.readFileSync(file, "utf8");
  return fillTypography(lintModule.lint(text).designSystem, yaml.parse(frontMatterText(text)));
}

function parseArgs(argv) {
  const a = { tools: null, draft: null, existing: null, rules: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--tools") a.tools = argv[++i];
    else if (argv[i] === "--draft") a.draft = argv[++i];
    else if (argv[i] === "--existing") a.existing = argv[++i];
    else if (argv[i] === "--rule") a.rules.push(argv[++i]);
    else throw new Error(`知らない引数: ${argv[i]}`);
  }
  if (!a.tools || !a.draft) throw new Error("--tools と --draft の 2 つが要る");
  return a;
}

async function main() {
  let violations;
  try {
    const a = parseArgs(process.argv.slice(2));
    const linter = path.join(path.resolve(a.tools), "node_modules", "@google", "design.md", "dist", "linter", "index.js");
    const m = await import(pathToFileURL(linter).href);
    const yaml = createRequire(linter)("yaml");
    const draft = await loadState(m, yaml, a.draft);
    const existing = a.existing ? await loadState(m, yaml, a.existing) : null;
    const rules = [];
    for (const r of a.rules) {
      try {
        rules.push(await loadState(m, yaml, r));
      } catch (e) {
        // front matter を持たないルールの文書(HTML など)で道具が止まったときは、比べるトークンがないものとする。
      }
    }
    violations = check(draft, existing, rules, fs.readFileSync(a.draft, "utf8"));
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message.split("\n")[0]}`);
    process.exit(2);
  }
  console.log(JSON.stringify({ violations }));
  process.exit(violations.length === 0 ? 0 : 1);
}

if (require.main === module) main();
module.exports = { norm, sameProps, check, frontMatterText, fillTypography, keptLines };
