#!/usr/bin/env node
// 目的: スキル 1 本に、安全性と品質の検査と、スキル管理 DB への登録を流し、日時、中身のハッシュ値、安全性と品質の合否と指摘を JSON で出す。合否はスクリプトの終了コードと指摘の行だけで決める。
// 引数: <調べるスキルのフォルダ>
// 読むもの: そのフォルダ、このスキルのスクリプトと、checking-skill-with-template の check-in-db.mjs
// 書くもの: 標準出力。テストと見本を作るコマンドが書くものは、それぞれが決める
// 終了コード: 0 は安全性と品質がともに合格。1 はどちらかが不合格。2 は引数の誤り
// 安全性のうち、秘密の値、危ないコード、確認のない削除、ライセンス、部品の脆弱性は、ここでは調べない。スキルを DB に登録するときに、DB の側で調べる
import { existsSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
if (process.argv.length !== 3 || !existsSync(join(process.argv[2], "SKILL.md"))) { console.error("理由: 引数の数が違うか、渡したパスにファイルがない。渡し方: node scripts/inspect-skill.mjs <調べるスキルのフォルダ>\nユーザーが次にすること: 依頼のパスを確かめてから、もう一度実行する。"); process.exit(2); }
const DIR = realpathSync(process.argv[2]), MD = join(DIR, "SKILL.md");
const HERE = dirname(fileURLToPath(import.meta.url)), CHECK = join(HERE, "..", "..", "checking-skill-with-template", "scripts");
const run = (script, args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", timeout: 1000000, maxBuffer: 1e8 });
const lines = (s) => (s || "").split("\n").filter((l) => l.trim());
// 指摘の JSON を出すスクリプト
const fromJson = (r) => { try { const j = JSON.parse(r.stdout); return j.findings ? j.findings.map((f) => `${f.file}:${f.line} ${f.message}`) : [j.why, ...j.failed].filter(Boolean); } catch { return lines(r.stderr).slice(0, 3); } };
const entry = (name, r, messages) => ({ script: name, exit: r.status, pass: r.status === 0, messages });
const json = (dir, name, args = [DIR]) => { const r = run(join(dir, name), args); return entry(name.replace(".mjs", ""), r, r.status === 0 ? [] : fromJson(r)); };
// スキル管理 DB に登録できるか。見出し、表、step の文、スクリプトの頭、案内の形は、DB の制約が決めるので、断られた理由をそのまま指摘にする
// リンクの先へたどると、隣の 共通 のフォルダが見えなくなるので、渡されたパスのまま渡す
const db = () => { const r = run(join(CHECK, "check-in-db.mjs"), [resolve(process.argv[2])]); return entry("check-in-db", r, r.status === 0 ? [] : r.status === 1 ? lines(r.stdout).filter((l) => l.startsWith("  ")).map((l) => l.trim()) : lines(r.stderr).slice(0, 3)); };
const safety = [json(HERE, "check-unicode.mjs")];
const quality = [json(HERE, "check-schema.mjs"), json(HERE, "check-structure.mjs"), db(), json(HERE, "run-skill-tests.mjs")];
const hash = run(join(HERE, "content-hash.mjs"), [DIR]);
const d = new Date(), two = (n) => String(n).padStart(2, "0");
const part = (checks) => ({ pass: checks.every((c) => c.pass), checks });
const result = { skill: DIR, datetime: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`, content_hash: hash.status === 0 ? hash.stdout.trim() : null, safety: part(safety), quality: part(quality) };
process.stdout.write(JSON.stringify(result, null, 2) + "\n");
process.exitCode = result.safety.pass && result.quality.pass && result.content_hash ? 0 : 1;
