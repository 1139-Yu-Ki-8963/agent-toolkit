#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 select-findings が、値の要る指摘を「全部直して」から除き、指定された値を案の {値} に入れることと、行 check-fix-plan が、根拠のある値と指定された値だけを通すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/e2eを動かす.json の行 select-findings と check-fix-plan、sarif-fixture.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { toSarif, legacyItem } = require("../../../共通/scripts/tests/sarif-fixture.js");

const { judgeSync } = require("../../../共通/scripts/shared/確かめる.mjs");
const limitsIn = (a) => judgeSync({ rules: path.join(__dirname, "../../../共通/scripts/tests/表/上限の読み取り.sql"), inputs: { 対: { 中身: [{ b: "", a }] } } }).出す物.上限[0];

const D = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "fix-limit-")));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (script, ...a) => spawnSync(process.execPath, [path.join(__dirname, "..", script), ...a], { encoding: "utf8" });
const write = (name, body) => { const p = path.join(D, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body)); return p; };
write("schema.sql", "name VARCHAR(40)\n");

const sarif = toSarif([
  legacyItem(1, "直す", { file: "a.html", fix_before: "<input>", fix_after: '<input maxlength="40">' }),
  legacyItem(7, "直す", { file: "a.jsx", fix_before: "<input />", fix_after: "<input maxLength={{値}} />" }),
  legacyItem(9, "直す", { file: "a.html" }),
]);
sarif.runs[0].results[0].properties["上限の根拠"] = [{ file: "schema.sql", line: 1, quote: "name VARCHAR(40)" }];
sarif.runs[0].results[1].properties["値が要る"] = "値";
sarif.runs[0].results[2].properties["値が要る"] = "手";
const J = write("指摘の一覧.json", sarif);
const select = (reply) => run("../../共通/scripts/shared/e2eを動かす.mjs", "select-findings", J, write("返事.txt", reply), path.join(D, "選んだ指摘.json"));

test("「全部直して」は値の要る指摘を除き、除いた番号を渡して、直しの報告に出す", () => {
  const r = select("全部直して");
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepEqual([out.fix, out.value_needed, out.manual_needed], [[1], [7], [9]]);
  write("直しの案.json", { folder: D, project: D, files: [], unresolved: [] });
  const report = run("../../共通/scripts/直しを書く.mjs", "指摘", "報告", D, "--checks", "[]");
  // 直していない指摘の番号が、報告に出ることを確かめるため
  assert.match(report.stdout, /入力の上限の値が要るため、直していない指摘: 7\n直すときは、値を決めて「7 は \(値\) で直して」/);
  // 直していない指摘の番号が、報告に出ることを確かめるため
  assert.match(report.stdout, /値の決まらない箇所を手で直すため、直していない指摘: 9/);
  assert.equal(select("7 を直して").status, 1);
  assert.equal(select("9 を直して").status, 1);
});

test("「7 は 80 で直して」で 80 が入り、理由の括弧の中の「8 は 90 で」は値にしない", () => {
  const r = select("7 は 80 で直して。1 は直さない(理由(8 は 90 で)。あとで)");
  assert.equal(r.status, 0, r.stdout);
  const [item] = JSON.parse(fs.readFileSync(path.join(D, "選んだ指摘の中身.json"), "utf8"));
  assert.deepEqual([item.number, item.fix_after, item.user_value], [7, "<input maxLength={80} />", 80]);
});

test("直しの確かめは、根拠のある値と指定された値だけを通す", () => {
  select("1 を直して。7 は 80 で直して");
  const check = (number, before, after) => {
    const page = write(`w-${number}/page.html`, `<div>\n${before}\n</div>\n`);
    const edits = write("直しの組-1.json", [{ numbers: [number], quote: before, occurrence: 1, before, after }]);
    write("直しの案.json", { folder: D, project: D, files: [{ path: page, file: "page.html", guessed: false, status: "書く", edits, fixes: [{ number, line: 2, change: "上限を足した" }] }], unresolved: [{ number: number === 1 ? 7 : 1, url: "", width: [], where: "a:1", guessed_file: "なし", reason: "file が空" }], skip: [], no_recommended: [], skip_rows: [] });
    return run("../../共通/scripts/shared/e2eを動かす.mjs", "check-fix-plan", D);
  };
  assert.equal(check(1, "<input>", '<input maxlength="40">').status, 0);
  assert.equal(check(7, "<input>", '<input maxlength="80">').status, 0);
  const wrong = check(7, "<input>", '<input maxlength="90">');
  assert.equal(wrong.status, 5, wrong.stderr);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(wrong.stderr, /根拠のある値でも指定された値でもない maxlength 90 を書く/);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(check(7, "<input>", '<input maxlength="{値}">').stderr, /値の決まっていない \{値\} を書く/);
});

test('{ value: 80 } と [80, "文"] の形は、中の値だけを読む', () => {
  const read = (s) => limitsIn(s).map((x) => [x.value, s.slice(x.at, x.at + x.value.length)]);
  for (const s of ['maxLength: { value: 80 }', 'maxLength: { message: "長い", value: 80 }', 'rules={{ maxLength={{ value: 80 }} }}', 'maxlength: [80, "長い"]']) assert.deepEqual(read(s), [['80', '80']], s);
  assert.deepEqual(read('maxLength: { value: {値} }'), [['{値}', '{値}']]);
  assert.deepEqual(read('maxlength: { message: "長い" }'), []);
});

test('上限のあとに「名前:」で始まる属性が続いても、上限を読み落とさない', () => {
  for (const [s, v] of [['<input maxlength="80" :disabled="x">', '80'], ['<input maxlength=80 :class="c">', '80'], ['<input pattern="abc" :value="v">', 'abc'], ['<input pattern=[0-9]+>', '[0-9]+']]) assert.deepEqual(limitsIn(s).map((x) => x.value), [v], s);
});
