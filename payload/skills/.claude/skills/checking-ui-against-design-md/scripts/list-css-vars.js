#!/usr/bin/env node
// プロジェクトのフォルダの下の CSS の変数の定義を集めて JSON に書く(step 5-3)。
// 終了コード 0 正常、2 呼び出しの誤り。
const fs = require("fs");
const path = require("path");
const { SKIP_DIRS, isSecret } = require("./list-ui-files.js");

const SKIP_MORE = new Set(["mockups", "mocks", "__mocks__", "e2e", "docs", "tests", "test", "__tests__", "stories", ".storybook", "storybook-static", "fixtures"]);
const SKIP_FILE = /\.(test|spec|stories)\.[^.]+$/;
const EXTS = new Set([".css", ".scss", ".sass", ".less", ".html", ".htm", ".vue", ".svelte", ".jsx", ".tsx", ".js", ".ts"]);
const PATTERNS = [/(?<![\w-])['"]?(--[A-Za-z0-9_-]+)['"]?\s*:\s*([^;}\n]*)/g, /setProperty\(\s*['"](--[A-Za-z0-9_-]+)['"]\s*,\s*([^)\n]*)/g];

function varsInText(text) {
  const out = [];
  String(text).split(/\r?\n/).forEach((line, i) => {
    for (const re of PATTERNS) {
      for (const m of line.matchAll(re)) {
        const raw = m[2].trim();
        const quoted = raw.match(/^(['"])(.*?)\1/);
        out.push({ name: m[1], line: i + 1, value: (quoted ? quoted[2] : raw.replace(/[,\s]+$/, "")).slice(0, 80) });
      }
    }
  });
  return out;
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !SKIP_MORE.has(entry.name)) walk(full, out);
    } else if (entry.isFile() && !isSecret(entry.name) && !SKIP_FILE.test(entry.name) && EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

function collect(root) {
  const vars = {};
  let files = 0;
  for (const file of walk(root, []).sort()) {
    const found = varsInText(fs.readFileSync(file, "utf8"));
    if (found.length > 0) files++;
    const rel = path.relative(root, file).split(path.sep).join("/");
    for (const v of found) (vars[v.name] = vars[v.name] || []).push({ file: rel, line: v.line, value: v.value });
  }
  return { vars, files };
}

function insertTarget(vars) {
  const count = {};
  for (const defs of Object.values(vars)) for (const d of defs) if (/\.(css|scss)$/i.test(d.file)) count[d.file] = (count[d.file] || 0) + 1;
  const files = Object.keys(count).sort((a, b) => count[b] - count[a] || a.localeCompare(b));
  return files.length > 0 ? files[0] : "";
}

function parseArgs(argv) {
  const a = { root: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") a.root = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else throw new Error(`知らない引数: ${argv[i]}`);
  }
  if (!a.root || !a.out) throw new Error("--root と --out が要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const root = path.resolve(a.root);
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`プロジェクトのフォルダがない: ${root}`);
    const { vars, files } = collect(root);
    const target = insertTarget(vars);
    fs.writeFileSync(a.out, JSON.stringify({ root: root.split(path.sep).join("/"), insert_target: target, vars }, null, 2));
    console.log(`集めた: ${Object.keys(vars).length} 個の CSS の変数(${files} 本のファイル)。置く先の CSS のファイル: ${target || "なし"}`);
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { varsInText, collect, insertTarget, SKIP_MORE };
