#!/usr/bin/env node
// 目的: 調べるスキルに付いているテスト(*.test.mjs、*.test.js、tests フォルダの下の test-*.mjs)を全部流し、終了コード 0、実行 1 件以上、飛ばし 0 件のときだけ合格とする。
// 引数: <調べるスキルのフォルダ> [--out <結果の JSON のパス>]
// 読むもの: そのフォルダの scripts/ の下のテスト、環境変数 SKILL_DATA_CHECK_TOOLS(ないときは、そのスキルの .tools、次に同じ置き場のほかのスキルの .tools のうち Ajv を持つもの)、テストが環境変数で受け取るツールの置き場の一覧(../../../テストで使うツールの置き場.local.json か、環境変数 TEST_TOOLS_LIST のファイル。ないときは渡さない)
// 書くもの: --out のファイル(ないときは標準出力)。テストが書くものは、テストが決める
// 終了コード: 0 は合格。1 は不合格。2 は引数の誤りか、書けない
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve, relative, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
const A = process.argv.slice(2), oi = A.indexOf("--out"), OUT = oi >= 0 ? A[oi + 1] : "", DIR = A.find((a, i) => oi < 0 || (i !== oi && i !== oi + 1));
if (!DIR || (oi >= 0 && !OUT) || A.length !== (oi >= 0 ? 3 : 1) || !existsSync(join(DIR, "SKILL.md"))) { console.error("理由: 引数の数が違うか、渡したパスにファイルがない。渡し方: node scripts/run-skill-tests.mjs <調べるスキルのフォルダ> [--out <結果の JSON のパス>]\nユーザーが次にすること: 依頼のパスを確かめてから、もう一度実行する。"); process.exit(2); }
const root = resolve(DIR);
// 見本のフォルダの中のテストは、スキルのテストが読む材料なので流さない。
const walk = (d) => !existsSync(d) ? [] : readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith(".") && e.name !== "node_modules" && !/見本|sample|fixture/i.test(e.name)).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const files = walk(join(root, "scripts")).filter((p) => /(\.test\.m?js|[\\/]tests[\\/](.*[\\/])?test-[^\\/]*\.mjs)$/.test(relative(root, p))).sort();
const hasAjv = (t) => ["ajv", "ajv-formats", "ajv-keywords"].every((m) => existsSync(join(t, "node_modules", m)));
const near = () => [join(root, ".tools"), ...readdirSync(dirname(root)).sort().map((n) => join(dirname(root), n, ".tools"))].find(hasAjv);
const tools = process.env.SKILL_DATA_CHECK_TOOLS || near();
// ブラウザや lint のツールの置き場は PC ごとに違うので、公開しない一覧から読む。環境変数に値があるときは、その値を使う。
const LIST = process.env.TEST_TOOLS_LIST || fileURLToPath(new URL("../../../テストで使うツールの置き場.local.json", import.meta.url));
const places = Object.fromEntries(Object.entries(existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : {}).map(([k, p]) => [k, p.replace(/^~(?=\/)/, homedir())]).filter(([k, p]) => !process.env[k] && existsSync(p)));
// 呼び出し元が node --test の中でも、数を読めるように、子のテストの印を外す。
const env = { ...process.env, ...places, ...(tools ? { SKILL_DATA_CHECK_TOOLS: tools } : {}) };
delete env.NODE_TEST_CONTEXT;
let code = null, out = "";
if (files.length) { const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap", ...files], { cwd: root, env, encoding: "utf8", timeout: 900000, maxBuffer: 1e8 }); code = r.status; out = r.stdout || ""; }
const count = (name) => Number((out.match(new RegExp(`^# ${name} (\\d+)`, "m")) || [])[1] || 0);
const tests = count("tests"), skipped = count("skipped") + count("todo"), fail = count("fail") + count("cancelled");
const failed = [...out.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1].replace(root, "").slice(0, 200)).slice(0, 20);
const why = !files.length ? "テストのファイルがない" : code !== 0 ? `テストが終了コード ${code} で終わった` : !tests ? "実行したテストが 0 件" : skipped ? `飛ばしたテストが ${skipped} 件` : "";
const result = { script: "run-skill-tests", target: root, pass: !why, why, files: files.map((p) => relative(root, p).split("\\").join("/")), tests, fail, skipped, failed };
try { const R = JSON.stringify(result, null, 2) + "\n"; if (OUT) writeFileSync(OUT, R); else process.stdout.write(R); } catch (e) { console.error(`理由: 結果の JSON を書けない: ${e.message}。\nユーザーが次にすること: 結果の JSON の書き先を、調べるスキルのフォルダの外の、まだないファイルのパスにしてから、もう一度実行する。`); process.exit(2); }
process.exitCode = why ? 1 : 0;
