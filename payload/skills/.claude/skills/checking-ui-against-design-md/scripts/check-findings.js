#!/usr/bin/env node
// 照合者の返り値の JSON の形と、直し方の案の CSS の変数を検証する(step 6-6、6-8)。
// 終了コード 0 正常、1 形の崩れたファイルがある、2 呼び出しの誤り、3 形は合い、定義のない CSS の変数を書く案だけがある。
const fs = require("fs");
const path = require("path");

const STRINGS = ["rule_file", "rule_id", "rule_viewpoint", "file", "quote", "rule_quote", "problem", "fix_before", "fix_reason"];
const RULE_ID = /^(Colors|Typography|Layout|Elevation|Shapes|Components|Motion|Accessibility)-\d{2,}$/;
const CHECKED_BY = ["code", "measure", "photo"];
const KINDS = ["replace", "insert"];

function problemOf(item) {
  if (item === null || typeof item !== "object" || Array.isArray(item)) return "指摘がオブジェクトでない";
  for (const k of STRINGS) if (typeof item[k] !== "string") return `${k} が文字列でない`;
  if (!RULE_ID.test(item.rule_id)) return "rule_id が「<番号の頭の語>-<2 桁以上の番号>」の形でない";
  if (!Number.isInteger(item.rule_line) || item.rule_line < 1) return "rule_line が 1 以上の整数でない";
  if (!Number.isInteger(item.line) || item.line < 0) return "line が 0 以上の整数でない";
  if (!Number.isInteger(item.occurrence) || item.occurrence < 1) return "occurrence が 1 以上の整数でない";
  if (typeof item.decision_needed !== "boolean") return "decision_needed が真偽値でない";
  if (!KINDS.includes(item.kind)) return "kind が replace か insert でない";
  if (item.kind === "insert") {
    if (item.file.trim() === "") return "kind が insert の指摘の file が空";
    if (item.fix_before !== "") return "kind が insert の指摘の fix_before が空の文字列でない";
    if (typeof item.insert_after !== "string") return "kind が insert の指摘の insert_after が文字列でない";
    if (Array.isArray(item.fix_after) ? item.fix_after.some((x) => x.trim() === "") : item.fix_after.trim() === "") return "kind が insert の指摘の fix_after が空";
  }
  if (!Array.isArray(item.checked_by) || item.checked_by.length === 0 || item.checked_by.some((x) => !CHECKED_BY.includes(x))) return "checked_by が code、measure、photo の 1 つ以上の配列でない";
  if (item.decision_needed) {
    if (!Array.isArray(item.fix_after) || item.fix_after.length < 2 || item.fix_after.some((x) => typeof x !== "string")) return "decision_needed が true なのに fix_after が 2 つ以上の文字列の配列でない";
  } else if (typeof item.fix_after !== "string") {
    return "decision_needed が false なのに fix_after が文字列でない";
  }
  if ("photo_area" in item && !("url" in item)) return "photo_area を持つ指摘が url を持たない";
  if ("url" in item) {
    if (typeof item.url !== "string" || typeof item.selector !== "string") return "画面の指摘の url か selector が文字列でない";
    const widths = Array.isArray(item.width) ? item.width : [item.width];
    if (widths.length === 0 || widths.some((w) => !Number.isInteger(w))) return "画面の指摘の width が整数か整数の配列でない";
    const photos = Array.isArray(item.photo) ? item.photo : [item.photo];
    if (photos.length === 0 || photos.some((p) => typeof p !== "string")) return "画面の指摘の photo が文字列か文字列の配列でない";
    if (typeof item.file_guessed !== "boolean") return "画面の指摘の file_guessed が真偽値でない";
    if ("photo_area" in item) {
      if (typeof item.photo_area !== "string" || item.photo_area.trim() === "") return "写真の指摘の photo_area が空でない文字列でない";
    } else if (item.selector === "") {
      return "写真の指摘でない画面の指摘の selector が空";
    }
  }
  return null;
}

function squash(text) {
  return String(text ?? "").replace(/[ \t\r\n]+/g, " ").trim();
}

function optionsOf(item) {
  return Array.isArray(item.fix_after) ? item.fix_after : [item.fix_after];
}

function valueKey(option) {
  const re = /(?<![\w-])([A-Za-z][A-Za-z-]*)\s*:\s*['"`]?((?:[^;,'"`{}\n:()]|\((?:[^()]|\([^()]*\))*\))+?)['"`]?\s*(?=[;,}\n]|$)/g;
  const pairs = [...String(option ?? "").matchAll(re)].map((m) => `${m[1].replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()).toLowerCase()}:${squash(m[2]).toLowerCase()}`);
  return pairs.length > 0 ? JSON.stringify([...new Set(pairs)].sort()) : null;
}

function optionKey(option) {
  return valueKey(option) ?? squash(option);
}

function undefinedVars(option, defined) {
  const own = new Set([...String(option ?? "").matchAll(/(?<![\w-])(--[A-Za-z0-9_-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...String(option ?? "").matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)].map((m) => m[1]));
  return [...used].filter((v) => !defined.has(v) && !own.has(v));
}

function varProblemOf(item, defined) {
  const options = optionsOf(item);
  for (let k = 0; k < options.length; k++) {
    const u = undefinedVars(options[k], defined);
    if (u.length > 0) return `fix_after の案 ${k + 1} が、定義のない CSS の変数 ${u.join("、")} を書く`;
  }
  return null;
}

function placeKey(f) {
  const widths = (Array.isArray(f.width) ? f.width : [f.width]).slice().sort((a, b) => a - b);
  return JSON.stringify([f.url, widths, f.selector, f.selector ? "" : squash(f.photo_area)]);
}

function sameFix(a, b) {
  if (("url" in a) !== ("url" in b)) return false;
  const set = (f) => JSON.stringify(optionsOf(f).map(optionKey).sort());
  if (set(a) !== set(b)) return false;
  if ("url" in a) return placeKey(a) === placeKey(b);
  const end = (f) => (Number.isInteger(f.line_end) ? f.line_end : f.line);
  return a.file === b.file && a.line <= end(b) && b.line <= end(a);
}

function duplicates(findings) {
  const pairs = [];
  for (let i = 0; i < findings.length; i++) {
    for (let j = i + 1; j < findings.length; j++) if (sameFix(findings[i], findings[j])) pairs.push([findings[i].number ?? i + 1, findings[j].number ?? j + 1]);
  }
  return pairs;
}

function readVars(file) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!data || typeof data.vars !== "object" || data.vars === null) throw new Error(`${file} が CSS の変数の一覧の形でない`);
  return new Set(Object.keys(data.vars));
}

function insertProblemOf(item, root) {
  if (item.kind !== "insert") return null;
  const full = path.isAbsolute(item.file) ? item.file : path.join(root || process.cwd(), item.file);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return `kind が insert の指摘の file ${item.file} がない`;
  if (item.insert_after === "") return null;
  const hits = fs.readFileSync(full, "utf8").split(/\r?\n/).filter((l) => l === item.insert_after).length;
  return hits === 1 ? null : `insert_after の行が ${item.file} に ${hits} 回ある(1 回であること)`;
}

function checkFile(file, opts = {}) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return { form: fs.existsSync(file) ? "JSON として読めない" : "ファイルがない" };
  }
  if (!Array.isArray(data)) return { form: "指摘の配列でない" };
  for (let i = 0; i < data.length; i++) {
    const p = problemOf(data[i]);
    if (p) return { form: `${i + 1} 件目の ${p}` };
    const ins = insertProblemOf(data[i], opts.root);
    if (ins) return { form: `${i + 1} 件目の ${ins}` };
  }
  if (opts.merged) {
    const d = duplicates(data);
    if (d.length > 0) return { form: `同じ直しの指摘が 2 件ある(番号 ${d.map((x) => x.join(" と ")).join("、")})` };
  }
  if (opts.defined) {
    for (let i = 0; i < data.length; i++) {
      const v = varProblemOf(data[i], opts.defined);
      if (v) return { vars: `${i + 1} 件目の ${v}` };
    }
  }
  return {};
}

function parseArgs(argv) {
  const a = { cssVars: null, merged: false, root: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--css-vars") a.cssVars = argv[++i];
    else if (argv[i] === "--merged") a.merged = true;
    else if (argv[i] === "--root") a.root = argv[++i];
    else a.files.push(argv[i]);
  }
  if (a.files.length === 0 || (a.cssVars !== null && !a.cssVars)) throw new Error("返り値のファイルのパスが 1 つ以上要る");
  return a;
}

function main() {
  let a;
  let defined = null;
  try {
    a = parseArgs(process.argv.slice(2));
    if (a.cssVars) defined = readVars(a.cssVars);
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
  let broken = 0;
  let varBroken = 0;
  for (const f of a.files) {
    const r = checkFile(f, { merged: a.merged, defined, root: a.root });
    if (r.form) {
      console.log(`${f}: ${r.form}`);
      broken++;
    } else if (r.vars) {
      console.log(`${f}: ${r.vars}`);
      varBroken++;
    }
  }
  if (broken > 0) process.exit(1);
  if (varBroken > 0) process.exit(3);
  console.log(`形が合う: ${a.files.length} 件`);
}

if (require.main === module) main();
module.exports = { problemOf, insertProblemOf, checkFile, squash, optionsOf, valueKey, optionKey, undefinedVars, varProblemOf, placeKey, duplicates };
