#!/usr/bin/env node
// Google の DESIGN.md の仕様が、DESIGN.md の形の元にした版と同じかを確かめる(step 1-6、1-9)。
// 終了コード 0 正常、1 指摘あり(仕様の sha256 が違うか、最新版の仕様をまだ確かめていない)、2 呼び出しの誤り。
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const PKG = "@google/design.md";

function parseForm(text) {
  const start = text.indexOf("## 元にした Google の仕様の版");
  if (start < 0) return null;
  const rest = text.slice(start + 1);
  const next = rest.indexOf("\n## ");
  const section = next < 0 ? rest : rest.slice(0, next);
  const version = section.match(/`@google\/design\.md` の `([^`]+)`/);
  const sha = section.match(/sha256: `([0-9a-f]{64})`/);
  if (!version || !sha) return null;
  return { formVersion: version[1], formSha256: sha[1] };
}

function sha256Of(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function installedVersion(toolsDir) {
  const p = path.join(toolsDir, "node_modules", PKG, "package.json");
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")).version;
}

function specSha256(toolsDir) {
  const bin = path.join(toolsDir, "node_modules", PKG, "dist", "index.js");
  if (!fs.existsSync(bin)) return null;
  return sha256Of(execFileSync(process.execPath, [bin, "spec"], { maxBuffer: 64 * 1024 * 1024 }));
}

function readRecord(recordPath) {
  if (!recordPath || !fs.existsSync(recordPath)) return null;
  try {
    const r = JSON.parse(fs.readFileSync(recordPath, "utf8"));
    if (typeof r.version !== "string" || typeof r.sha256 !== "string") return null;
    return { version: r.version, sha256: r.sha256 };
  } catch (e) {
    return null;
  }
}

function compare(latest, specVersion, form, sha256, record) {
  const recordedVersion = record && record.sha256 === form.formSha256 ? record.version : null;
  return {
    latest,
    formVersion: form.formVersion,
    formSha256: form.formSha256,
    specVersion,
    sha256,
    match: sha256 !== null && sha256 === form.formSha256,
    recordedVersion,
    latestCheckNeeded: latest !== form.formVersion && latest !== recordedVersion && specVersion !== latest,
  };
}

function parseArgs(argv) {
  const a = { tools: null, form: null, latest: null, record: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--tools") a.tools = argv[++i];
    else if (argv[i] === "--form") a.form = argv[++i];
    else if (argv[i] === "--latest") a.latest = argv[++i];
    else if (argv[i] === "--record") a.record = argv[++i];
    else throw new Error(`知らない引数: ${argv[i]}`);
  }
  if (!a.tools || !a.form || !a.latest) throw new Error("--tools、--form、--latest の 3 つが要る");
  return a;
}

function main() {
  let a;
  try {
    a = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
  if (!fs.existsSync(a.form)) {
    console.log(`呼び出しの誤り: DESIGN.md の形のファイルがない: ${a.form}`);
    process.exit(2);
  }
  const form = parseForm(fs.readFileSync(a.form, "utf8"));
  if (!form) {
    console.log("呼び出しの誤り: DESIGN.md の形のファイルに、章「元にした Google の仕様の版」の版と sha256 がない");
    process.exit(2);
  }
  let sha;
  try {
    sha = specSha256(a.tools);
  } catch (e) {
    console.log(`呼び出しの誤り: design.md spec を実行できない: ${e.message.split("\n")[0]}`);
    process.exit(2);
  }
  const r = compare(a.latest.trim(), installedVersion(a.tools), form, sha, readRecord(a.record));
  console.log(JSON.stringify(r));
  process.exit(r.match && !r.latestCheckNeeded ? 0 : 1);
}

if (require.main === module) main();
module.exports = { parseForm, sha256Of, compare, installedVersion, specSha256, readRecord };
