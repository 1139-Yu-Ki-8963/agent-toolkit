#!/usr/bin/env node
// 目的: 決まり 決まり/まとめ.sql/check-token-merge.sql をパッケージを使わずに確かめ、パッケージで読む分は、ツールのフォルダにパッケージがあるときだけ流して終了コードを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/まとめ.sql/check-token-merge.sql、tool-facts.mjs、shared/、2 つ上の .tools/(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { pathToFileURL } = require("url");
const SCRIPTS = path.join(__dirname, "..");
const load = (rel) => import(pathToFileURL(path.join(SCRIPTS, rel)).href);
let judgeSync;
test.before(async () => { ({ judgeSync } = await load("../../共通/scripts/shared/確かめる.mjs")); });
const TOOLS = path.join(__dirname, "..", "..", ".tools");
const HAS_TOOLS = fs.existsSync(path.join(TOOLS, "node_modules", "@google", "design.md", "dist", "linter", "index.js"));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-token-merge-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
// 解決したトークンの組を、パッケージを使わずに決まりへ渡し、違反を返す。
const pairs = (s) => ({ 状態: Object.fromEntries(Object.entries(s).map(([g, m]) => [g, [...m].map(([n, v]) => [n, g === "components" ? [...v.properties] : v])])) });
function check(draft, existing, rules, draftText = "") {
  const file = path.join(D, "draft-text.md");
  fs.writeFileSync(file, draftText);
  const r = judgeSync({ rules: path.join(SCRIPTS, "決まり/まとめ.sql/check-token-merge.sql"), inputs: { draft: { 値: file }, 下書き: { 中身: pairs(draft) }, 既存: { 中身: existing && pairs(existing) }, ルール: { 中身: rules.map(pairs) } } });
  assert.deepStrictEqual(r.問題, []);
  return JSON.parse(r.出す物.表示[0]).violations;
}
const run = (args) => spawnSync(process.execPath, [path.join(SCRIPTS, "../../共通/scripts/shared", "書き出す.mjs"), "決まり/まとめ.sql/check-token-merge.sql", "--事実", "tool-facts.mjs", ...args.flatMap((a, i) => (i % 2 ? [] : [`${a.slice(2)}:=${args[i + 1]}`]))], { encoding: "utf8" });

const color = (hex) => ({ type: "color", hex });
const dim = (value) => ({ type: "dimension", value, unit: "px" });
const state = (o) => ({
  colors: new Map(Object.entries(o.colors || {})),
  typography: new Map(Object.entries(o.typography || {})),
  rounded: new Map(Object.entries(o.rounded || {})),
  spacing: new Map(Object.entries(o.spacing || {})),
  components: new Map(Object.entries(o.components || {}).map(([k, v]) => [k, { properties: new Map(Object.entries(v)) }])),
});

test("既にあるトークンと同じ値で、名前が違うトークンを追加したら違反", () => {
  const e = state({ colors: { primary: color("#3366cc") } });
  const d = state({ colors: { primary: color("#3366cc"), gold: color("#3366cc") } });
  assert.deepStrictEqual(check(d, e, []).map((v) => v.kind), ["既にあるトークンと同じ値の新しい名前"]);
});

test("追加した部品の解決した値が、ルールの文書と違えば違反", () => {
  const e = state({ rounded: { sm: dim(8) } });
  const r = state({ rounded: { sm: dim(4) }, components: { "link-button": { rounded: dim(4) } } });
  const ng = state({ rounded: { sm: dim(8) }, components: { "link-button": { rounded: dim(8) } } });
  const ok = state({ rounded: { sm: dim(8), "sm-s1": dim(4) }, components: { "link-button": { rounded: dim(4) } } });
  assert.deepStrictEqual(check(ng, e, [r]).map((v) => v.kind), ["ルールの文書のトークンの値がない", "追加した部品の値がルールの文書と違う"]);
  assert.deepStrictEqual(check(ok, e, [r]), []);
});

test("ルールの文書の部品を、既にある部品と同じ名前でもなく、下書きにも追加していなければ違反", () => {
  const e = state({ components: { "primary-button": { padding: dim(12) } } });
  const r = state({ components: { "main-button": { padding: dim(12) } } });
  assert.deepStrictEqual(check(e, e, [r]).map((v) => v.kind), ["ルールの文書の部品を追加していない"]);
});

test("typography も、既にあるトークンと同じ値の新しい名前を違反とする", () => {
  const t = { type: "typography", fontFamily: "Example Sans", fontSize: dim(14) };
  const e = { ...state({}), typography: new Map([["body", t]]) };
  const d = { ...state({}), typography: new Map([["body", t], ["body-md", t]]) };
  assert.deepStrictEqual(check(d, e, []).map((v) => v.kind), ["既にあるトークンと同じ値の新しい名前"]);
});

test("どの部品も指さないルールの文書のトークンでも、値が下書きのどこにもなければ違反", () => {
  const e = state({ spacing: { xxl: dim(32) } });
  const r = state({ spacing: { xxl: dim(48) } });
  const ng = state({ spacing: { xxl: dim(32) } });
  const ok = state({ spacing: { xxl: dim(32), "xxl-s1": dim(48) } });
  assert.deepStrictEqual(check(ng, e, [r]), [{ kind: "ルールの文書のトークンの値がない", path: "spacing.xxl" }]);
  assert.deepStrictEqual(check(ok, e, [r]), []);
});

test("ルールの文書のトークンの値は、採らなかった決まりの行に <キー>.<名前> で残してもよい", () => {
  const e = state({ spacing: { xxl: dim(32) } });
  const r = state({ spacing: { xxl: dim(48) } });
  const text = "### Layout-01: 余白は spacing のトークンを使う\n- 採らなかった決まり: S1 「spacing.xxl: 48px」(採らなかった理由: 既にある値を採った)\n";
  assert.deepStrictEqual(check(e, e, [r], text), []);
  assert.strictEqual(check(e, e, [r], "- 出典: S1 「spacing.xxl: 48px」").length, 1);
});

test("同じ値の既にあるトークンがあれば、ルールの文書のトークンの値は残っているとする", () => {
  const e = state({ rounded: { sm: dim(8), xs: dim(4) } });
  const r = state({ rounded: { sm: dim(4) } });
  assert.deepStrictEqual(check(e, e, [r]), []);
});

test("既にある部品にキーを追加するか値を変えたら違反", () => {
  const e = state({ components: { card: { padding: dim(14) } } });
  const d = state({ components: { card: { padding: dim(14), rounded: dim(8) } } });
  assert.deepStrictEqual(check(d, e, []).map((v) => v.kind), ["既にある部品の値が変わった"]);
});

test("既にある部品と同じ名前のルールの文書の部品は、既にある値のままでよい", () => {
  const e = state({ components: { card: { padding: dim(14) } } });
  const r = state({ components: { card: { padding: dim(16) } } });
  assert.deepStrictEqual(check(e, e, [r]), []);
});

test("front matter のトークンだけを読み、パッケージが捨てた単位のない lineHeight を、YAML の生の値で補う", { skip: HAS_TOOLS ? false : "パッケージ(.tools/)がない" }, async () => {
  const { default: facts } = await load("tool-facts.mjs");
  const read = async (name, text) => { const f = path.join(D, name); fs.writeFileSync(f, text); return (await facts({ tools: TOOLS, draft: f })).下書き.状態; };
  const s = await read("body.md", "---\nname: t\ntypography:\n  body-sm:\n    fontFamily: Example Sans\n    fontSize: 12px\n    lineHeight: 1.5\n---\n## Overview\n");
  // パッケージの版によって、単位のない値は、生の値か、単位が空の大きさになる
  assert.strictEqual(s.typography[0][1].lineHeight.value ?? s.typography[0][1].lineHeight, 1.5);
  assert.deepStrictEqual([s.typography[0][1].fontSize.value, s.typography[0][1].fontSize.unit], [12, "px"]);
  assert.deepStrictEqual((await read("no-front.md", "## Overview\n")).colors, []);
});

test("lineHeight だけが違う typography は、同じ値の新しい名前としない", () => {
  const t = (lineHeight) => ({ type: "typography", fontSize: dim(12), lineHeight });
  const e = { ...state({}), typography: new Map([["body-sm", t(1.6)]]) };
  assert.deepStrictEqual(check({ ...state({}), typography: new Map([["body-sm", t(1.6)], ["body-sm-s1", t(1.5)]]) }, e, []), []);
});

test("パッケージで読むときも、単位のない lineHeight の違いを見つける", { skip: HAS_TOOLS ? false : "パッケージ(.tools/)がない" }, () => {
  const e = path.join(D, "lh-e.md");
  const ng = path.join(D, "lh-ng.md");
  const ok = path.join(D, "lh-ok.md");
  const head = '---\nname: t\ncolors:\n  primary: "#3366cc"\ntypography:\n  small:\n    fontFamily: Example Sans\n    fontSize: 12px\n    lineHeight: 1.6\n';
  fs.writeFileSync(e, head + "---\n## Overview\nx\n");
  fs.writeFileSync(ng, head + "  small-s1:\n    fontFamily: Example Sans\n    fontSize: 12px\n    lineHeight: 1.6\n---\n## Overview\nx\n");
  fs.writeFileSync(ok, head + "  small-s1:\n    fontFamily: Example Sans\n    fontSize: 12px\n    lineHeight: 1.5\n---\n## Overview\nx\n");
  assert.strictEqual(run(["--tools", TOOLS, "--draft", ng, "--existing", e]).status, 1);
  assert.strictEqual(run(["--tools", TOOLS, "--draft", ok, "--existing", e]).status, 0);
});

test("パッケージがないときは、入れてよいかを聞く step へ進む終了コード 8", () => {
  const f = path.join(D, "no-tool.md");
  fs.writeFileSync(f, "---\nname: t\n---\n");
  const r = run(["--tools", path.join(D, "ない"), "--draft", f]);
  assert.strictEqual(r.status, 8, r.stderr);
  assert.match(r.stderr, /1 回だけ聞き、入れて/);
});

test("パッケージで front matter を読み、違反があれば終了コード 1", { skip: HAS_TOOLS ? false : "パッケージ(.tools/)がない" }, () => {
  const e = path.join(D, "e.md");
  const d = path.join(D, "d.md");
  fs.writeFileSync(e, '---\nname: t\ncolors:\n  primary: "#3366cc"\n---\n## Overview\nx\n');
  fs.writeFileSync(d, '---\nversion: alpha\nname: t\ncolors:\n  primary: "#3366cc"\n  gold: "#3366cc"\n---\n## Overview\nx\n');
  assert.strictEqual(run(["--tools", TOOLS, "--draft", e, "--existing", e]).status, 0);
  assert.strictEqual(run(["--tools", TOOLS, "--draft", d, "--existing", e]).status, 1);
  assert.strictEqual(run(["--draft", d]).status, 2);
});
