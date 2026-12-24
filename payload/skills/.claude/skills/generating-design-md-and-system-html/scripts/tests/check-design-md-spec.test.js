#!/usr/bin/env node
// 目的: check-design-md-spec.js が、版と sha256 を読み、一致、不一致、最新版の仕様をまだ確かめていないとき、記録があるとき、--write-record のときの JSON と終了コードを出すことと、中止の 2 行を標準エラーに出すことを確かめる。npm とネットワークを使わない
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-design-md-spec.js、2 つ上の references/DESIGN.mdの形.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "check-design-md-spec.js");
const { parseForm, sha256Of, compare, installedVersion, specSha256, readRecord } = require(S);
const FORM = path.join(__dirname, "..", "..", "references", "DESIGN.mdの形.md");
// 記録のファイルの形は Ajv で確かめるので、Ajv がないときは、記録を読むか書くテストを飛ばす。
const skip = require("child_process").spawnSync(process.execPath, ["--input-type=module", "-e", `import { AJV_SKIP } from ${JSON.stringify(require("url").pathToFileURL(path.join(__dirname, "ajv-skip.mjs")).href)}; process.exit(AJV_SKIP ? 1 : 0)`]).status === 0 ? false : "Ajv がない";
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-check-design-md-spec-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));

const SPEC = "# DESIGN.md spec\nversion: alpha\n";
const SPEC_SHA = crypto.createHash("sha256").update(SPEC).digest("hex");
const formText = (version, sha) => `# DESIGN.md の形\n\n## 元にした Google の仕様の版\n\n- 検査の道具: npm の \`@google/design.md\` の \`${version}\`\n- 仕様の版: \`version: alpha\`\n- 仕様の中身の sha256: \`${sha}\`(\`design.md spec\` が出す文の sha256)\n\n## ファイルの置き場と名前\n\n- sha256: \`${"0".repeat(64)}\`\n`;

function makeTools(name, version) {
  const dir = path.join(D, name);
  const pkg = path.join(dir, "node_modules", "@google", "design.md");
  fs.mkdirSync(path.join(pkg, "dist"), { recursive: true });
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "@google/design.md", version }));
  fs.writeFileSync(path.join(pkg, "dist", "index.js"), `process.stdout.write(${JSON.stringify(SPEC)});\n`);
  return dir;
}
function writeForm(name, version, sha) {
  const p = path.join(D, name);
  fs.writeFileSync(p, formText(version, sha));
  return p;
}
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });

test("本物の DESIGN.md の形から版と sha256 を読む", () => {
  const f = parseForm(fs.readFileSync(FORM, "utf8"));
  assert.ok(f);
  assert.match(f.formVersion, /^\d+\.\d+\.\d+$/);
  assert.match(f.formSha256, /^[0-9a-f]{64}$/);
});

test("章「元にした Google の仕様の版」の中の値だけを読む", () => {
  const f = parseForm(formText("0.4.0", "a".repeat(64)));
  assert.deepStrictEqual(f, { formVersion: "0.4.0", formSha256: "a".repeat(64) });
});

test("章がないときは null を返す", () => {
  assert.strictEqual(parseForm("# DESIGN.md の形\n\n## ファイルの置き場と名前\n"), null);
});

test("sha256 は出力のバイトをそのまま数える", () => {
  assert.strictEqual(sha256Of(Buffer.from(SPEC)), SPEC_SHA);
  assert.notStrictEqual(sha256Of(Buffer.from(SPEC.trim())), SPEC_SHA);
});

const FORM_OBJ = { formVersion: "0.4.0", formSha256: SPEC_SHA };

test("最新版が形の版と同じで sha256 が合えば、一致し、最新版を確かめる要はない", () => {
  const r = compare("0.4.0", "0.4.0", FORM_OBJ, SPEC_SHA, null);
  assert.deepStrictEqual(r, { latest: "0.4.0", formVersion: "0.4.0", formSha256: SPEC_SHA, specVersion: "0.4.0", sha256: SPEC_SHA, match: true, recordedVersion: null, latestSpecDiffers: false, latestCheckNeeded: false });
});

test("最新版が形の版と違い、記録もなければ、最新版を確かめる要がある", () => {
  const r = compare("0.5.0", "0.4.0", FORM_OBJ, SPEC_SHA, null);
  assert.strictEqual(r.match, true);
  assert.strictEqual(r.latestCheckNeeded, true);
});

test("最新版を入れた道具で比べたときは、最新版を確かめる要はない", () => {
  const r = compare("0.5.0", "0.5.0", FORM_OBJ, SPEC_SHA, null);
  assert.strictEqual(r.latestCheckNeeded, false);
  assert.strictEqual(r.match, true);
});

test("最新版が記録の版と同じで、記録の sha256 が形と同じなら、確かめ直さない", () => {
  const r = compare("0.5.0", "0.4.0", FORM_OBJ, SPEC_SHA, { version: "0.5.0", sha256: SPEC_SHA });
  assert.strictEqual(r.recordedVersion, "0.5.0");
  assert.strictEqual(r.latestCheckNeeded, false);
});

test("記録の版が最新版と同じで、記録の sha256 が形と違えば、最新版の仕様が形と違うと知らせ済みとして、確かめ直さない", () => {
  const r = compare("0.5.0", "0.4.0", FORM_OBJ, SPEC_SHA, { version: "0.5.0", sha256: "d".repeat(64) });
  assert.strictEqual(r.recordedVersion, null);
  assert.strictEqual(r.latestSpecDiffers, true);
  assert.strictEqual(r.latestCheckNeeded, false);
});

test("記録の版が最新版と違い、記録の sha256 が形と違えば、記録を使わず、最新版を確かめる要がある", () => {
  const r = compare("0.5.1", "0.4.0", FORM_OBJ, SPEC_SHA, { version: "0.5.0", sha256: "d".repeat(64) });
  assert.strictEqual(r.latestSpecDiffers, false);
  assert.strictEqual(r.latestCheckNeeded, true);
});

test("npm にさらに新しい版が出たら、記録があっても確かめ直す", () => {
  const r = compare("0.6.0", "0.4.0", FORM_OBJ, SPEC_SHA, { version: "0.5.0", sha256: SPEC_SHA });
  assert.strictEqual(r.latestCheckNeeded, true);
});

test("sha256 が違えば一致しない", () => {
  const r = compare("0.5.0", "0.5.0", { formVersion: "0.4.0", formSha256: "b".repeat(64) }, SPEC_SHA, null);
  assert.strictEqual(r.match, false);
});

test("道具が入っていなければ、入っている版と sha256 は null で、一致しない", () => {
  const dir = path.join(D, "empty");
  fs.mkdirSync(dir);
  assert.strictEqual(installedVersion(dir), null);
  assert.strictEqual(specSha256(dir), null);
  const r = compare("0.4.0", null, FORM_OBJ, null, null);
  assert.strictEqual(r.match, false);
});

test("入っている版と spec の sha256 を道具のフォルダから読む", () => {
  const dir = makeTools("tools-read", "0.4.0");
  assert.strictEqual(installedVersion(dir), "0.4.0");
  assert.strictEqual(specSha256(dir), SPEC_SHA);
});

test("記録のファイルがないか、形が違えば、記録がないものとして null を返す", { skip }, async () => {
  assert.strictEqual(await readRecord(null), null);
  assert.strictEqual(await readRecord(path.join(D, "no-record.json")), null);
  const bad = path.join(D, "bad-record.json");
  fs.writeFileSync(bad, "{");
  assert.strictEqual(await readRecord(bad), null);
  fs.writeFileSync(bad, JSON.stringify({ version: "0.5.0", sha256: "x" }));
  assert.strictEqual(await readRecord(bad), null);
  const good = path.join(D, "good-record.json");
  fs.writeFileSync(good, JSON.stringify({ version: "0.5.0", sha256: SPEC_SHA }));
  assert.deepStrictEqual(await readRecord(good), { version: "0.5.0", sha256: SPEC_SHA });
});

test("形の版の道具で一致し、最新版が形の版なら、JSON を出して終了コード 0", () => {
  const r = run(["--tools", makeTools("tools-ok", "0.4.0"), "--form", writeForm("ok.md", "0.4.0", SPEC_SHA), "--latest", "0.4.0\n"]);
  assert.strictEqual(r.status, 0);
  const j = JSON.parse(r.stdout);
  assert.strictEqual(j.match, true);
  assert.strictEqual(j.latest, "0.4.0");
});

test("sha256 が違えば終了コード 1 で、中止の 2 行を標準エラーに出す", () => {
  const r = run(["--tools", makeTools("tools-ng", "0.4.0"), "--form", writeForm("ng.md", "0.4.0", "c".repeat(64)), "--latest", "0.4.0"]);
  assert.strictEqual(r.status, 1);
  assert.strictEqual(JSON.parse(r.stdout).match, false);
  assert.match(r.stderr, /^理由: ツールのフォルダの @google\/design\.md 0\.4\.0 の仕様の sha256 .+\nユーザーが次にすること: .+/);
});

test("最新版の仕様をまだ確かめていなければ終了コード 5", () => {
  const r = run(["--tools", makeTools("tools-old", "0.4.0"), "--form", writeForm("old.md", "0.4.0", SPEC_SHA), "--latest", "0.5.0"]);
  assert.strictEqual(r.status, 5);
  assert.strictEqual(JSON.parse(r.stdout).latestCheckNeeded, true);
});

test("記録が最新版を持てば終了コード 0", { skip }, () => {
  const rec = path.join(D, "record-ok.json");
  fs.writeFileSync(rec, JSON.stringify({ version: "0.5.0", sha256: SPEC_SHA }));
  const r = run(["--tools", makeTools("tools-rec", "0.4.0"), "--form", writeForm("rec.md", "0.4.0", SPEC_SHA), "--latest", "0.5.0", "--record", rec]);
  assert.strictEqual(r.status, 0);
  assert.strictEqual(JSON.parse(r.stdout).recordedVersion, "0.5.0");
});

test("最新版を入れた一時のフォルダで仕様が同じなら終了コード 0", () => {
  const r = run(["--tools", makeTools("tools-latest", "0.5.0"), "--form", writeForm("latest.md", "0.4.0", SPEC_SHA), "--latest", "0.5.0"]);
  assert.strictEqual(r.status, 0);
  assert.strictEqual(JSON.parse(r.stdout).specVersion, "0.5.0");
});

test("--write-record は、道具が最新版で仕様が同じときだけ記録を書いて終了コード 0", { skip }, () => {
  const rec = path.join(D, "written-record.json");
  const r = run(["--tools", makeTools("tools-write", "0.5.0"), "--form", writeForm("write.md", "0.4.0", SPEC_SHA), "--latest", "0.5.0", "--write-record", rec]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(rec, "utf8")), { version: "0.5.0", sha256: SPEC_SHA });
});

test("--write-record は、道具の版が最新版でないときに、記録を書かずに終了コード 1 と中止の 2 行", () => {
  const rec = path.join(D, "not-written.json");
  const r = run(["--tools", makeTools("tools-wrong", "0.4.0"), "--form", writeForm("wrong.md", "0.4.0", SPEC_SHA), "--latest", "0.5.0", "--write-record", rec]);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /^理由: @google\/design\.md の最新版 0\.5\.0 を一時フォルダに入れられなかった/);
  assert.strictEqual(fs.existsSync(rec), false);
});

test("--write-record は、最新版の仕様が形と違うときに、中止せず、違いを記録に書いて終了コード 6 と、違いありの JSON を出す", { skip }, () => {
  const rec = path.join(D, "differs-record.json");
  const r = run(["--tools", makeTools("tools-changed", "0.5.0"), "--form", writeForm("changed.md", "0.4.0", "d".repeat(64)), "--latest", "0.5.0", "--write-record", rec]);
  assert.strictEqual(r.status, 6, r.stderr);
  assert.strictEqual(r.stderr, "");
  const j = JSON.parse(r.stdout);
  assert.strictEqual(j.match, false);
  assert.strictEqual(j.latestSpecDiffers, true);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(rec, "utf8")), { version: "0.5.0", sha256: SPEC_SHA });
});

test("引数が足りないと終了コード 2 で、中止の 2 行を標準エラーに出す", () => {
  const r = run(["--tools", D]);
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /^理由: 呼び出しの誤り: .+\nユーザーが次にすること: .+/);
});

test("形のファイルに版の章がないと終了コード 2", () => {
  const p = path.join(D, "noform.md");
  fs.writeFileSync(p, "# x\n");
  assert.strictEqual(run(["--tools", D, "--form", p, "--latest", "0.4.0"]).status, 2);
});
