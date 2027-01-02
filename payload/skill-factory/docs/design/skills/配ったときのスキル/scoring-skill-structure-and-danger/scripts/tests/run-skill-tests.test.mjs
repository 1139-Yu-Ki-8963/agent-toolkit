#!/usr/bin/env node
// 目的: run-skill-tests.mjs が、成功するテストで 0 を、失敗・飛ばし・テストなしで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて成功。1 は失敗がある
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const S = join(dirname(fileURLToPath(import.meta.url)), "..", "run-skill-tests.mjs");
const D = mkdtempSync(join(process.env.TMPDIR || "/tmp", "test-run-skill-tests-"));
process.on("exit", () => rmSync(D, { recursive: true, force: true }));
let fail = 0;
const skill = (name, files) => { const d = join(D, name); for (const [p, c] of Object.entries({ "SKILL.md": "# 見本\n", ...files })) { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), c); } return d; };
const run = (args) => { const r = spawnSync(process.execPath, [S, ...args], { encoding: "utf8" }); let j = null; try { j = JSON.parse(r.stdout); } catch { j = null; } return { code: r.status, j }; };
const t = (name, cond) => { console.log(`${cond ? "成功" : "失敗"}: ${name}`); if (!cond) fail = 1; };
const nt = (body) => `import { test } from "node:test";\n${body}\n`;

let r = run([skill("ok", { "scripts/tests/a.test.mjs": nt(`test("a", () => {});`), "scripts/tests/test-b.mjs": "process.exit(0);\n", "scripts/tests/見本/x.test.mjs": "process.exit(1);\n" })]);
t("成功するテストは、終了コード 0(見本のフォルダは流さない)", r.code === 0 && r.j && r.j.pass && r.j.tests === 2);
r = run([skill("tool", { "scripts/test-entries.mjs": "process.exit(2);\n", "scripts/tests/a.test.mjs": nt(`test("a", () => {});`) })]);
t("tests の外の test-*.mjs はスキルのスクリプトなので流さない", r.code === 0 && r.j && r.j.files.join() === "scripts/tests/a.test.mjs");
r = run([skill("ng", { "scripts/tests/test-b.mjs": "process.exit(1);\n" })]);
t("失敗するテストは、終了コード 1", r.code === 1 && r.j && r.j.fail === 1);
r = run([skill("skip", { "scripts/tests/a.test.mjs": nt(`test("a", () => {}); test("b", { skip: "ツールがない" }, () => {});`) })]);
t("飛ばしたテストがあれば、終了コード 1", r.code === 1 && r.j && r.j.skipped === 1);
// ツールの置き場の一覧のとおりに、環境変数をテストへ渡す。
const need = skill("need", { "scripts/tests/a.test.mjs": nt(`test("a", { skip: process.env.SAMPLE_TOOL_DIR ? false : "ツールがない" }, () => {});`) });
const listAt = (p) => { const f = join(D, "tools.json"); writeFileSync(f, JSON.stringify({ SAMPLE_TOOL_DIR: p })); return { ...process.env, TEST_TOOLS_LIST: f }; };
t("一覧の置き場があれば、環境変数で渡して飛ばさない", spawnSync(process.execPath, [S, need], { env: listAt(D) }).status === 0);
t("一覧の置き場がなければ、渡さずに終了コード 1", spawnSync(process.execPath, [S, need], { env: listAt(join(D, "ない")) }).status === 1);
r = run([skill("none", {})]);
t("テストのないスキルは、終了コード 1", r.code === 1 && r.j && r.j.why === "テストのファイルがない");
t("引数がないときは、終了コード 2", run([]).code === 2);
process.exit(fail);
