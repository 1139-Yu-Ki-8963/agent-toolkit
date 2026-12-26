#!/usr/bin/env node
// 目的: スキル 1 本に安全性と品質の検査を全部流し、日時、中身のハッシュ値、安全性と品質の合否と指摘を JSON で出す。合否はスクリプトの終了コードと指摘の行だけで決める。
// 引数: <調べるスキルのフォルダ>
// 読むもの: そのフォルダ、このスキルと checking-skill-with-template の検査のスクリプト、雛形 skill-template.md
// 書くもの: 標準出力。テストと見本を作るコマンドが書くものは、それぞれが決める
// 終了コード: 0 は安全性と品質がともに合格。1 はどちらかが不合格。2 は引数の誤り
import { existsSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
if (process.argv.length !== 3 || !existsSync(join(process.argv[2], "SKILL.md"))) { console.error("使い方: node inspect-skill.mjs <調べるスキルのフォルダ>"); process.exit(2); }
const DIR = realpathSync(process.argv[2]), MD = join(DIR, "SKILL.md");
const HERE = dirname(fileURLToPath(import.meta.url)), CHECK = join(HERE, "..", "..", "checking-skill-with-template", "scripts");
const TEMPLATE = join(HERE, "..", "..", "..", "rules", "skill-writing", "skill-template", "skill-template.md");
const run = (script, args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", timeout: 1000000, maxBuffer: 1e8 });
const lines = (s) => (s || "").split("\n").filter((l) => l.trim());
// 指摘の JSON を出すスクリプト
const fromJson = (r) => { try { const j = JSON.parse(r.stdout); return j.findings ? j.findings.map((f) => `${f.file}:${f.line} ${f.message}`) : [j.why, ...j.failed].filter(Boolean); } catch { return lines(r.stderr).slice(0, 3); } };
// 指摘を 1 件 1 行で出すスクリプト
const fromRows = (r) => r.status === 2 || r.status === null ? lines(r.stderr).slice(0, 3) : lines(r.stdout);
const entry = (name, r, messages) => ({ script: name, exit: r.status, pass: r.status === 0, messages });
const json = (dir, name, args = [DIR]) => { const r = run(join(dir, `${name}.mjs`), args); return entry(name, r, r.status === 0 ? [] : fromJson(r)); };
const rows = (name, args) => { const r = run(join(CHECK, `${name}.mjs`), args); return entry(name, r, r.status === 0 ? [] : fromRows(r)); };
// 安全性と品質の行が混ざるスクリプトは、行で分ける。実行できなかったときは、両方を不合格にする。
const split = (name, args, isSafety) => {
  const e = rows(name, args), broken = e.exit !== 0 && e.exit !== 1;
  const part = (messages) => ({ ...e, pass: !broken && !messages.length, messages: broken ? e.messages : messages });
  return [part(e.messages.filter(isSafety)), part(e.messages.filter((m) => !isSafety(m)))];
};
const [dangerSafe, dangerQuality] = split("check-danger-patterns", [MD], (m) => /秘密の値と例の値|個人の情報と行末の CR|見えない文字|コマンドを実行する形/.test(m));
const [commonSafe, commonQuality] = split("compare-common-rules", [TEMPLATE, DIR], (m) => m.startsWith("| 安全性"));
const safety = [...["check-safety-text", "check-secrets", "check-code-risk", "check-dependencies", "check-unicode", "check-license"].map((n) => json(HERE, n)), dangerSafe, commonSafe];
const quality = [
  json(HERE, "check-schema"), json(HERE, "check-structure"),
  ...["check-frontmatter", "check-folder-and-references", "check-required-lines", "check-heading-order", "check-script-headers", "check-guide", "check-intermediate-names", "check-fixed-phases", "check-flow-step-numbers", "check-sample-states"].map((n) => rows(n, [MD])),
  dangerQuality, commonQuality, json(HERE, "run-skill-tests"),
];
const hash = run(join(HERE, "content-hash.mjs"), [DIR]);
const d = new Date(), two = (n) => String(n).padStart(2, "0");
const part = (checks) => ({ pass: checks.every((c) => c.pass), checks });
const result = { skill: DIR, datetime: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`, content_hash: hash.status === 0 ? hash.stdout.trim() : null, safety: part(safety), quality: part(quality) };
process.stdout.write(JSON.stringify(result, null, 2) + "\n");
process.exitCode = result.safety.pass && result.quality.pass && result.content_hash ? 0 : 1;
