#!/usr/bin/env node
// 目的: component-scope.js が、部品の規則の 3 つの文の形から対象の要素の集まりを決め、クラスのない th を th の部品の規則の対象に入れないことと、開始タグの中にテンプレートのタグを持つ要素のクラスを読むことと、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の component-scope.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { AJV_SKIP } = require("./ajv-skip.mjs");
if (AJV_SKIP) { console.log(`飛ばした: ${AJV_SKIP}`); process.exit(0); }
const S = path.join(__dirname, "..", "component-scope.js");
const { parseScope, elementsOf, scopeTargets } = require(S);
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-component-scope-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (rel, body) => { const p = path.join(D, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); return p; };

const COMMON = "th の部品 G1 のうち、クラス `cell`、`head` をすべて持つ要素は、`th.cell.head`(基本)、`th.cell.head.wide`(変種) のどれかの作りにする";
const BUILDS = "td の部品 G2 は、対象を `td.num`、`td.date` に当たる要素だけとし、そのどれかの作りにする";
const OLD = "th の部品は、次の作りのどれかにしなければならない";
const OLD_NONE = "td の部品は、使う作りがない場合は使わない";

const a = parseScope(COMMON);
t("共通のクラスの形は、タグとクラスの両方を読む", a.kind === "classes" && a.tag === "th" && a.group === "G1" && a.classes.join(",") === "cell,head");
const b = parseScope(BUILDS);
t("作りを並べる形は、並べた作りのタグとクラスを読む", b.kind === "builds" && b.builds.length === 2 && b.builds[0].tag === "td" && b.builds[1].classes[0] === "date");
t("既存の 2 つの形は、タグの全体を対象にする", parseScope(OLD).kind === "tag" && parseScope(OLD).tag === "th" && parseScope(OLD_NONE).kind === "tag");
t("部品の規則でない文は null", parseScope("色はトークンで書く") === null);

const tags = elementsOf(["<table>", "<tr>", "<th>題名</th>", `<th class="cell head" <%= attr %>>`, "  題名", "</th>", `<th class="cell">額</th>`, "</tr></table>"].join("\n"), "th");
t("クラスのない th のクラスは空、開始タグの中にテンプレートのタグを持つ th のクラスを読む", tags.length === 3 && tags[0].classes.length === 0 && tags[1].classes.join(",") === "cell,head");
t("要素の終了行は、閉じタグの行", tags[1].line === 4 && tags[1].line_end === 6);
t("引用符の中にテンプレートのタグがあっても、クラスを読む", elementsOf(`<th class="cell <%= x ? "head" : "" %>">a</th>`, "th")[0].classes.includes("cell"));
{
  // 一覧になかった書き方(<?php ?>、{{ }}、x-bind:class、class:名前、[class.名前]、.erb のファイル)を、class="cell head" と同じに読む。
  const cls = (src) => elementsOf(src, "th")[0]?.classes.join(",");
  t("<?php ?> と {{ }} の区切りを持つ class の値と開始タグは、<% %> と同じにクラスを読む", cls(`<th class="cell <?php echo "x" ?> head" <?php echo "a>b" ?>>a</th>`) === "cell,head" && cls(`<th class="cell {{ x }} head">a</th>`) === "cell,head" && cls(`<th class="cell {{ ok ? "y" : "" }} head">a</th>`) === "cell,head");
  t("クラスを組み立てる属性(x-bind:class、class:名前、[class.名前])のクラスを、class の値と同じに読む", cls(`<th class="cell" x-bind:class="{ head: open }">a</th>`) === "cell,head" && cls(`<th class="cell" class:head={ok}>a</th>`) === "cell,head" && cls(`<th class="cell" [class.head]="ok">a</th>`) === "cell,head");
  const erb = w("b.erb", ["<table>", `<th class="cell head" <%= attr %>>基本</th>`, `<th class="cell">一部</th>`, "</table>"].join("\n"));
  const r2 = scopeTargets([{ id: "Components-01", text: COMMON }], [erb]);
  t(".erb のファイルの要素も、.html と同じに対象に入れる", r2.targets.length === 1 && r2.targets[0].line === 2);
}

const file = w("a.html", ["<table>", `<th>クラスなし</th>`, `<th class="cell head">基本</th>`, `<th class="cell">一部</th>`, `<td class="num">1</td>`, `<td>2</td>`, "</table>"].join("\n"));
const rules = [{ id: "Components-01", text: COMMON }, { id: "Components-02", text: BUILDS }, { id: "Colors-01", text: "色はトークンで書く" }];
const r = scopeTargets(rules, [file]);
const th = r.targets.filter((x) => x.rule_id === "Components-01");
t("共通のクラスの規則の対象は、クラスをすべて持つ th だけで、クラスのない th と一部のクラスの th を含まない", th.length === 1 && th[0].line === 3);
const td = r.targets.filter((x) => x.rule_id === "Components-02");
t("作りを並べる規則の対象は、並べた作りに当たる td だけで、クラスのない td を含まない", td.length === 1 && td[0].line === 5);
t("部品の規則でない規則は、対象の決め方を持たない", r.rules.length === 2 && !r.rules.some((x) => x.rule_id === "Colors-01"));
const all = scopeTargets([{ id: "Components-03", text: OLD }], [file]);
t("既存の形は、th の全体が対象で、td は対象でない", all.targets.length === 3 && all.targets.every((x) => x.tag === "th"));
t("CSS のファイルは走査しない", scopeTargets(rules, [w("a.css", ".cell { color: red; }")]).targets.length === 0);

// 規則の一覧の形のファイルが決める欄をすべて持つ規則
const fullRule = (id, over = {}) => ({ id, section: id.split("-")[0], section_title: id.split("-")[0], line: 1, text: "決まり", weight: "直す", where: "コード", pass_example: "なし", fail_example: "なし", scope: "なし", ...over });
const out = path.join(D, "out.json");
const rulesFile = w("rules.json", JSON.stringify({ rules: rules.map((x) => fullRule(x.id, x)), tokens: { colors: "なし", typography: "なし", rounded: "なし", spacing: "なし", components: "なし", motion: "なし" }, mismatches: [] }));
const run = spawnSync(process.execPath, [S, "--rules", rulesFile, "--out", out, file], { encoding: "utf8" });
t("コマンドは、規則と対象の要素の数を出して書く", run.status === 0 && JSON.parse(run.stdout.trim().split("\n").at(-1)).対象の要素の数 === 2 && JSON.parse(fs.readFileSync(out, "utf8")).targets.length === 2);
const bad = spawnSync(process.execPath, [S, "--rules", path.join(D, "none.json"), "--out", out], { encoding: "utf8" });
const err = bad.stderr.trim().split("\n");
t("規則の一覧を読めないときは、終了コード 2 と標準エラーの 2 行を出す", bad.status === 2 && err.length === 2 && err[0].startsWith("理由: ") && err[1].startsWith("ユーザーが次にすること: "));
process.exit(failed);
