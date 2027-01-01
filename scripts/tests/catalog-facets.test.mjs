// 分類(言語、テストレベル、テストの視点、手法など)の確かめと、検索、絞り込み、件数の計算を確かめる。
// 今のデータを 1 か所だけ壊して、checkFacets が止めるかを見る。計算は、作った一覧の HTML に埋めたデータで見る。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { checkFacets } from "../catalog-facets.mjs";

const FS = createRequire(import.meta.url)("../facet-search.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const data = (n) => JSON.parse(fs.readFileSync(path.join(root, "catalog/データ", n), "utf8"));
const NOW = new Date("2027-01-10T00:00:00Z");

function run(edit, more = {}) {
  const x = { vocab: data("分類.json"), conf: data("目的.json"), tools: data("外部ツール.json").items };
  const goal = (id) => x.conf.goals.find((g) => g.id === id), tool = (id) => x.tools.find((t) => t.id === id);
  edit?.({ ...x, goal, tool, f: (id) => goal(id).facets });
  return checkFacets({ vocab: x.vocab, goals: x.conf.goals, targets: x.conf.targets, tools: x.tools, zipId: () => null, derive: () => ({}), now: NOW, ...more });
}
const stops = (name, edit, pattern, more) => test(name, () => { const r = run(edit, more); assert.match(r.errors.join("\n"), pattern); });

test("今の分類は、全部のセットと外部ツールで通る", () => {
  const r = run();
  assert.deepEqual(r.errors, []);
  assert.equal(r.sets.size, data("目的.json").goals.length);
});

stops("id の重なりを止める", ({ goal }) => { goal("e2e-test").id = "test-cases"; }, /id「test-cases」が重なっています/);
stops("id の形の違いを止める", ({ goal }) => { goal("e2e-test").id = "E2E テスト"; }, /ハイフンの形ではありません/);
stops("公開した id の変更を止める", ({ goal }) => { goal("e2e-test").id = "e2e"; }, /公開した id「e2e-test」が「e2e」に変わっています/, { previous: [{ name: "E2E テストを流す", id: "e2e-test" }] });
stops("zip の名前と違う id を止める", null, /zip の名前「ほか」と違います/, { zipId: () => "ほか" });
stops("分類がないセットを止める", ({ goal }) => { delete goal("e2e-test").facets; }, /分類 facets がありません/);
stops("言語の欄の欠落を止める", ({ f }) => { delete f("e2e-test").languages; }, /言語 languages がありません/);
stops("未登録の言語を止める", ({ tool }) => { tool("mutator").languages.values.push({ id: "cobol", support: "primary" }); }, /言語の「cobol」が、分類\.json にありません/);
stops("言語の欄に書いたツールを止める", ({ tool }) => { tool("mutator").languages.values.push({ id: "vitest", support: "primary" }); }, /言語の「vitest」.*「ツール」の語です/);
stops("未登録の手法を止める", ({ f }) => { f("test-cases").methods.values.push("monkey"); }, /手法の「monkey」/);
stops("未登録の話題を止める", ({ f }) => { f("test-cases").topics = ["benri"]; }, /話題の「benri」が、分類.json にありません/);
stops("根拠のない話題を止める", ({ f }) => { f("test-cases").topics = ["automation"]; }, /話題の根拠 evidence.topics がありません/);
stops("知らない項目を止める", ({ f }) => { f("test-cases").lang = "ts"; }, /知らない項目「lang」/);
stops("目的の知らない項目を止める", ({ goal }) => { goal("test-cases").lang = "ts"; }, /知らない項目「lang」/);
stops("手で書いた件数を止める", ({ f }) => { f("test-cases").skillCount = 4; }, /スクリプトがデータから計算する/);
stops("手で書いたセットの入手方法を止める", ({ f }) => { f("test-cases").acquisition = ["zip"]; }, /スクリプトがデータから計算する/);
stops("言語非依存と、個別の言語の同時の指定を止める", ({ f }) => { f("test-cases").languages.values = [{ id: "typescript", support: "primary" }]; }, /agnostic ですが、値を持っています/);
stops("値のない known を止める", ({ f }) => { f("test-cases").testLevels.values = []; }, /known ですが、値がありません/);
stops("根拠のない known を止める", ({ f }) => { delete f("test-cases").evidence.methods; }, /根拠 evidence\.methods がありません/);
stops("根拠のない言語非依存を止める", ({ f }) => { delete f("test-cases").evidence.languages; }, /根拠 evidence\.languages がありません/);
stops("カテゴリー「テスト」で、レベルを対象外にするのを止める", ({ f }) => { f("test-cases").testLevels = { state: "not-applicable" }; }, /not-applicable にできません/);
stops("カテゴリー「テスト」で、サブカテゴリーの欠落を止める", ({ f }) => { delete f("test-cases").subcategory; }, /subcategory がありません/);
stops("カテゴリーと合わないサブカテゴリーを止める", ({ f }) => { f("design-doc-check").subcategory = "test-design"; }, /カテゴリー「仕様」には付けられません/);
stops("決めた番号と合わないサブカテゴリーを止める", ({ f }) => { f("test-cases").placement.rule = 4; }, /番号 4 が/);
stops("境界値なのにブラックボックスがないのを止める", ({ f }) => { f("test-cases").testViews.values = ["white-box"]; }, /「境界値」は、テストの視点「ブラックボックス」を必ず含みます/);
stops("ミューテーションなのにホワイトボックスがないのを止める", ({ tool }) => { tool("tanstack-oracles").testViews.values = ["black-box"]; }, /「ミューテーション」は、テストの視点「ホワイトボックス」を必ず含みます/);
stops("ない相手との関係を止める", ({ f }) => { f("test-cases").relations = [{ type: "complements", id: "nothing" }]; }, /関係の相手「nothing」がありません/);
stops("自分との関係を止める", ({ f }) => { f("test-cases").relations = [{ type: "complements", id: "test-cases" }]; }, /自分を指しています/);
for (const k of ["url", "author", "checkedAt", "observedVersion", "license", "licenseUrl", "licenseChecked"]) stops(`外部ツールの出典の ${k} の欠落を止める`, ({ tool }) => { delete tool("mutator").source[k]; }, new RegExp(`出典の ${k} がありません`));
for (const [k, p] of [["maturity", /成熟度の「undefined」/], ["adoption", /採用の「undefined」/], ["acquisition", /入手方法 acquisition がありません/], ["origin", /出自の「undefined」/], ["parts", /部品 parts がありません/]]) stops(`外部ツールの ${k} の欠落を止める`, ({ tool }) => { delete tool("mutator")[k]; }, p);
stops("未来の確認日を止める", ({ tool }) => { tool("mutator").source.checkedAt = "2027-02-01"; }, /未来の日付です/);
stops("https でない出典を止める", ({ tool }) => { tool("mutator").source.url = "javascript:alert(1)"; }, /https:\/\/ で始まる URL ではありません/);
stops("候補の導入の案内を止める", ({ tool }) => { tool("mutator").adoption = "candidate"; }, /導入の案内 install を書けません/);
stops("候補の固定する版を止める", ({ tool }) => { tool("mutator").adoption = "candidate"; }, /固定する版 pinnedVersion を書けません/);
test("候補は、案内と版がなければ通る", () => { assert.deepEqual(run(({ tool }) => { const t = tool("mutator"); t.adoption = "candidate"; delete t.install; delete t.pinnedVersion; }).errors, []); });
stops("採用済みで、固定する版がない物を止める", ({ tool }) => { delete tool("mutator").pinnedVersion; }, /固定する版 pinnedVersion「undefined」/);
stops("採用済みで、版の範囲を書いた物を止める", ({ tool }) => { tool("mutator").pinnedVersion = "^0.5.15"; }, /1 つの版ではありません/);
stops("固定する版と確かめた版の違いを止める", ({ tool }) => { tool("mutator").source.observedVersion = "0.6.0"; }, /確かめた版 0.6.0 と違います/);
stops("採用済みで、導入の案内がない物を止める", ({ tool }) => { delete tool("mutator").install; }, /手順 steps がない/);
stops("確かめた記録がない案内を止める", ({ tool }) => { delete tool("mutator").install.checked; }, /checked/);
stops("安定版でないのに注意がない案内を止める", ({ tool }) => { delete tool("tanstack-oracles").install.cautions; }, /注意 cautions がありません/);
stops("版のない導入のコマンドを止める", ({ tool }) => { tool("mutator").install.steps[0].commands = ["npm install @mizchi/mutator@0.5.15 vitest"]; }, /「vitest」に、固定する版がありません/);
stops("別の版の導入のコマンドを止める", ({ tool }) => { tool("mutator").install.steps[0].commands = ["npm install @mizchi/mutator@0.5.14"]; }, /@mizchi\/mutator@0.5.15 がありません/);
stops("--no のない npx を止める", ({ tool }) => { tool("mutator").install.steps[1].commands = ["npx mutator"]; }, /npx --no -- と書いてください/);
stops("使わないと決めた入手先を止める", ({ tool }) => { tool("mutator").install.steps[1].commands = ["npx --no -- skills add https://skills.sh/x"]; }, /使えないコマンド/);
stops("2 つの語を指す別名を止める", ({ vocab }) => { FS.axis(vocab, "methods").terms[0].aliases.push("ＭＢＴ"); }, /2 つの語を指しています/);
stops("1 文字の別名を止める", ({ vocab }) => { FS.axis(vocab, "methods").terms[0].aliases.push("P"); }, /1 文字です/);
stops("語彙と重なる、物の別名を止める", ({ tool }) => { tool("mutator").aliases.push("変異テスト"); }, /と重なっています/);
stops("使わなくなった語を使う物を止める", ({ vocab }) => { Object.assign(FS.term(FS.axis(vocab, "methods").terms, "mutation"), { retired: true, movedTo: "coverage" }); }, /使わなくなった語です。「coverage」/);

test("確かめ直しの期限を過ぎた外部ツールは、止めずに知らせる", () => {
  const r = run(null, { now: new Date("2027-03-01T00:00:00Z") });
  assert.deepEqual(r.errors, []);
  assert.match(r.warnings.join("\n"), /期限切れ: 外部ツール tanstack-oracles/);
});

// ---- 計算。作った一覧の HTML のデータで見る ----
const html = fs.readFileSync(path.join(root, "payload/スキルと規約の一覧.html"), "utf8");
const embedded = (id) => JSON.parse(html.match(new RegExp(`<script type="application/json" id="${id}">(.*?)</script>`, "s"))[1]);
const V = embedded("vocab");
const all = embedded("data").flatMap((d) => d.goals.map((g) => ({ name: g.name, id: g.id, label: g.label, line: g.line, target: d.name, words: [...g.steps.filter((s) => s.s).flatMap((s) => [s.ja, s.s]), ...g.rules.flatMap((r) => [r.ja, r.name])], c: g.c, video: g.video })));
const ids = (list) => list.map((h) => h.g.id);
const find = (f) => { const r = FS.run(all, { f }, V); return { hits: ids(r.hits), unknown: ids(r.unknown) }; };
const words = (q) => ids(FS.run(all, { q }, V).hits);

test("TypeScript とミューテーションで、TanStack Oracles が見つかる", () => assert.ok(find({ languages: ["typescript"], methods: ["mutation"] }).hits.includes("tanstack-oracles")));
test("モデルベースの絞り込みと検索で、TanStack Oracles が見つかる", () => {
  assert.deepEqual(find({ methods: ["model-based"] }).hits, ["tanstack-oracles"]);
  for (const q of ["モデルベース", "MBT", "モデルベーステスト"]) assert.deepEqual(words(q), ["tanstack-oracles"]);
});
test("「テストケースを作る」が、単体、結合、総合のどれでも見つかる", () => { for (const l of ["unit", "integration", "system"]) assert.ok(find({ testLevels: [l] }).hits.includes("test-cases")); });
test("「E2E テストを流す」が、E2E、Playwright、実行で見つかる", () => {
  assert.deepEqual(find({ methods: ["e2e"] }).hits, ["e2e-test"]);
  assert.ok(find({ tools: ["playwright"] }).hits.includes("e2e-test"));
  for (const q of ["E2Eテスト", "E2E テスト", "ｅ２ｅ", "Playwright", "実行"]) assert.ok(words(q).includes("e2e-test"), q);
});
test("言語非依存は特定の言語でも出し、不明は別に分ける", () => {
  const r = find({ languages: ["typescript"] }), by = (state) => all.filter((g) => g.c.languages.state === state).map((g) => g.id);
  assert.ok(by("agnostic").length && by("unknown").length);
  assert.ok(by("agnostic").every((id) => r.hits.includes(id)));
  assert.deepEqual([...r.unknown].sort(), by("unknown").sort());
  assert.ok(find({ languages: ["python"] }).unknown.includes("tanstack-oracles"), "未確認の言語は不明の側に入る");
});
test("レベル、視点、手法を組み合わせて絞れる", () => assert.deepEqual(find({ testLevels: ["unit"], testViews: ["black-box"], methods: ["boundary-value"] }).hits, ["test-cases"]));
test("上の語で絞ると、下の語を持つ物も出る", () => {
  const g = { name: "例", id: "x", line: "", target: "テスト", words: [], c: { methods: { state: "known", values: ["coverage-c0"] } } };
  assert.equal(FS.match(g, { methods: ["coverage"] }, V), "hit");
  assert.equal(FS.match(g, { methods: ["coverage-c1"] }, V), "miss");
});
test("総合テストと E2E は同じ語にせず、関連する語として出す", () => {
  assert.deepEqual(FS.related("総合テスト", V), ["E2E"]);
  assert.match(FS.search(all.find((g) => g.id === "test-cases"), "総合テスト", V).why, /テストレベル: 総合/);
});
test("2 字の別名は、ほかの語の途中に当たらない", () => assert.ok(!words("TS").includes("daily-report")));
test("物を 1 件足すと、カテゴリー、絞り込み、検索の件数が 1 ずつ増える", () => {
  const more = [...all, { ...all.find((g) => g.id === "mutator"), id: "extra", name: "追加の例" }], a = FS.axis(V, "methods");
  const n = (list) => [FS.run(list, { target: "テスト" }, V).hits.length, FS.optionCounts(list, { f: {} }, a, V).mutation, FS.run(list, { q: "ミューテーション" }, V).hits.length];
  assert.deepEqual(n(more), n(all).map((x) => x + 1));
});
test("AI slop は、絞り込みでも検索でも見つかる", () => {
  assert.deepEqual(find({ topics: ["ai-slop"] }).hits, words("AI slop"));
  assert.ok(find({ topics: ["ai-slop"] }).hits.length);
});
test("URL に書いて読むと、同じ条件に戻り、知らない値は捨てる", () => {
  const s = { q: "a b", target: "テスト", sub: "test-design", f: { languages: ["typescript"], methods: ["mutation", "fuzzing"] } };
  assert.deepEqual(FS.fromQuery(FS.toQuery(s, V), V, ["テスト"]), { state: s, bad: [] });
  assert.deepEqual(FS.fromQuery("?lang=cobol&cat=なし", V, ["テスト"]).bad, ["なし", "cobol"]);
});
test("採用済みの外部ツールは、固定した版の案内と動画を持つ", () => { all.filter((g) => g.c.kind === "tool").forEach((g) => { assert.equal(g.c.adoption, "adopted"); assert.match(JSON.stringify(g.c.install), new RegExp("@" + g.c.pinnedVersion.replaceAll(".", "\\."))); assert.ok(g.video && g.video.seconds > 0, g.name); }); });
