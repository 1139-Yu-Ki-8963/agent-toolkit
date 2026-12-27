#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
// 合否は、日付を固定した脆弱性の一覧と比べて決める。--update のときだけ npm に問い合わせ、一覧を書き直す。
const UPDATE = process.argv.includes("--update"), LIST = process.env.DEPENDENCY_LIST || new URL("../references/脆弱性の一覧.json", import.meta.url);
const A = process.argv.slice(2).filter(a => a !== "--update"), oi = A.indexOf("--out"), OUT = oi >= 0 ? A[oi + 1] : "", DIR = A.find((a, i) => oi < 0 || (i !== oi && i !== oi + 1));
if (!DIR || (oi >= 0 && !OUT) || A.length !== (oi >= 0 ? 3 : 1) ||!existsSync(join(DIR, "SKILL.md"))) { console.error("使い方: node check-dependencies.mjs <調べるスキルのフォルダ> [--out <指摘の JSON のパス>]"); process.exit(2); } process.on("uncaughtException", e => { console.error(`調べられない: ${e.message}`); process.exit(2); });
const SEV = { CRITICAL: "重大", HIGH: "重大", MEDIUM: "注意", LOW: "注意", INFO: "参考" }, NPM_SEV = { critical: "CRITICAL", high: "HIGH", moderate: "MEDIUM", low: "LOW", info: "INFO" }, F = [];
const add = (src, item, n, message, fix) => F.push({ check: "check-dependencies", item, kind: "危険", severity: SEV[src], source_severity: src, dimension: null, deduction: 0, file: "SKILL.md", line: n, message, fix });
const L = readFileSync(join(DIR, "SKILL.md"), "utf8").split(/\r?\n/), pi = L.findIndex(s => /^## 前提ツール\s*$/.test(s)), sec = pi < 0 ? [] : L.slice(pi + 1), end = sec.findIndex(s => /^## /.test(s));
const rows = (end < 0 ? sec : sec.slice(0, end)).map((s, i) => [s, pi + 2 + i]).filter(([s]) => /^\|/.test(s)).map(([s, n]) => [s.split("|").slice(1, -1).map(c => c.trim().replace(/^`|`$/g, "")), n]);
const h = rows.length ? rows[0][0] : [], ti = h.indexOf("ツール"), ci = h.indexOf("区分"), vi = h.indexOf("版");
const deps = ti < 0 || ci < 0 || vi < 0 ? [] : rows.slice(2).filter(([r]) => r[ci] === "スキルごとのツール").map(([r, n]) => ({ name: r[ti], version: r[vi], line: n }));
let status = "済み";
if (!deps.length) status = "対象なし";
else {
  const readList = () => existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : { "部品": {} };
  const NET = /ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ENETUNREACH|EHOSTUNREACH|EPROXY|E403|network|FetchError|request to/i;
  // 部品 1 件を npm に問い合わせる。失敗は error に理由を返す。
  const audit = (pkg) => {
    const T = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "check-dependencies-")), cli = [join(dirname(process.execPath), "../lib/node_modules/npm/bin/npm-cli.js"), join(dirname(process.execPath), "node_modules/npm/bin/npm-cli.js")].find(p => existsSync(p));
    const npm = args => { const all = [...args, "--cache", join(T, "cache"), "--fetch-retries=0", "--fetch-timeout=20000", "--no-fund", "--update-notifier=false"], o = { cwd: T, encoding: "utf8", timeout: 180000 }; return cli ? spawnSync(process.execPath, [cli, ...all], o) : spawnSync("npm", all, o); };
    try {
      writeFileSync(join(T, "package.json"), JSON.stringify({ name: "scoring-skill-audit", version: "0.0.0", private: true, ...pkg }, null, 2));
      const ins = npm(["install", "--package-lock-only", "--ignore-scripts", "--no-audit"]), err = (ins.stderr || "") + (ins.error ? ins.error.message : "");
      const aud = ins.status === 0 ? npm(["audit", "--json"]) : null;
      let j = null; try { j = aud ? JSON.parse(aud.stdout) : null; } catch { j = null; }
      if (!j || j.error) return { error: err + (aud ? aud.stderr + JSON.stringify(j && j.error || "") : "") };
      return { vulns: Object.entries(j.vulnerabilities || {}).map(([name, v]) => { const titles = [...new Set((v.via || []).filter(x => typeof x === "object").map(x => x.title).filter(Boolean))]; return { "重さ": NPM_SEV[v.severity] || "MEDIUM", "部品": name, "版の範囲": v.range || "不明", "題名": titles.length ? titles.slice(0, 3).join("、") : `${(v.via || []).join("、")} から`, "直し方": v.fixAvailable && typeof v.fixAvailable === "object" ? `「${v.fixAvailable.name}」を版 ${v.fixAvailable.version} にする。` : v.fixAvailable ? "直した版に上げる。" : "直した版が出るまで、ほかの部品にする。" }; }) };
    } finally { rmSync(T, { recursive: true, force: true }); }
  };
  // 前提ツールの章か assets/tools.package.json の package.json が 1 通りで overrides を持つときは、版の一致する部品を、その組み合わせでまとめて調べる。
  // 部品を 1 件ずつ調べると、overrides で直した版が反映されないためである。
  const own = join(DIR, "assets/tools.package.json"), blocks = [...new Set([...[...(end < 0 ? sec : sec.slice(0, end)).join("\n").matchAll(/`(\{"dependencies".*?\})`/g)].map(m => m[1]), ...(existsSync(own) ? [readFileSync(own, "utf8")] : [])])];
  let combo = null; try { const j = blocks.length === 1 ? JSON.parse(blocks[0]) : null; if (j && Object.keys(j.overrides || {}).length) combo = { dependencies: j.dependencies, overrides: j.overrides }; } catch { combo = null; }
  const targets = [];
  for (const d of deps) {
    if (combo && combo.dependencies[d.name] === d.version) { if (!targets.some(t => t.pkg === combo)) targets.push({ key: `組み合わせ:${createHash("sha256").update(JSON.stringify(combo)).digest("hex").slice(0, 12)}`, pkg: combo, line: d.line }); }
    else targets.push({ key: `${d.name}@${d.version}`, pkg: { dependencies: { [d.name]: d.version } }, line: d.line });
  }
  for (const d of targets) {
    const key = d.key;
    const now = new Date(), two = n => String(n).padStart(2, "0"), today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    if (UPDATE && readList()["部品"][key]?.["調べた日"] !== today) {
      const r = audit(d.pkg);
      if (r.error !== undefined) { status = "調べられなかった"; const net = NET.test(r.error); add("INFO", "部品の脆弱性を調べられなかった", d.line, net ? "npm がネットワークにつながらず、部品の知られた脆弱性を調べられなかった。" : `npm の調べが失敗し、部品の知られた脆弱性を調べられなかった(${(r.error.split("\n").find(s => s.trim()) || "理由が出ていない").slice(0, 200)})。`, net ? "ネットワークにつながる場所で、もう一度調べる。" : "前提ツールの表のパッケージの名前と版を確かめる。"); continue; }
      const list = readList();
      list["部品"][key] = { "調べた日": today, ...(d.pkg === combo ? { "中身": combo } : {}), "脆弱性": r.vulns };
      writeFileSync(LIST, JSON.stringify(list, null, 2) + "\n");
    }
    const known = readList()["部品"][key];
    if (!known) { status = "調べられなかった"; add("INFO", "部品の脆弱性を調べられなかった", d.line, `脆弱性の一覧に、部品「${key}」がない。`, "ネットワークにつながる場所で、--update を付けて流し、一覧を書き直す。"); continue; }
    for (const v of known["脆弱性"]) add(v["重さ"], "部品の知られた脆弱性", d.line, `部品「${v["部品"]}」(版の範囲 ${v["版の範囲"]})に、知られた脆弱性がある(${v["題名"]})。`, v["直し方"]);
  }
}
try { const R = JSON.stringify({ script: "check-dependencies", target: resolve(DIR), status, packages: deps.map(d => `${d.name}@${d.version}`), findings: F }, null, 2) + "\n"; if (OUT) writeFileSync(OUT, R); else process.stdout.write(R); } catch (e) { console.error(`指摘の JSON を書けない: ${e.message}`); process.exit(2); }
process.exitCode = F.length ? 1 : 0;
