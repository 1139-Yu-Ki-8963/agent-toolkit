// --check が、catalog/データ/ の関連の食い違いと、物の表の食い違いを止めるかを確かめる。
// データのフォルダを一時フォルダに写して 1 つのファイルの 1 か所だけ壊し、環境変数 CATALOG_DATA_DIR で渡す。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const script = path.join(root, "scripts/build-skill-catalog.mjs");
const dataDir = path.join(root, "catalog/データ");

// 目的は、1 列の goals 配列に、カテゴリー target を持つ
const goalsOf = (j) => j.goals;

function checkWith(edit, file = "スキルの関連.json") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-data-"));
  for (const f of fs.readdirSync(dataDir)) fs.copyFileSync(path.join(dataDir, f), path.join(dir, f));
  if (edit) {
    const p = path.join(dir, file);
    const j = JSON.parse(fs.readFileSync(p, "utf8"));
    edit(j);
    fs.writeFileSync(p, JSON.stringify(j));
  }
  const r = spawnSync(process.execPath, [script, "--check"], { env: { ...process.env, CATALOG_DATA_DIR: dir }, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  return { code: r.status, out: r.stdout + r.stderr };
}

test("今のデータは --check を通る", () => {
  const r = checkWith(null);
  assert.equal(r.code, 0, r.out);
});

test("出す側の表「最終出力」にない output を止める", () => {
  const r = checkWith((j) => { j.relations[0].output = "ない出力の名前"; });
  assert.equal(r.code, 1);
  assert.match(r.out, /表「最終出力」の名前にありません/);
});

test("4 つの種類のどれでもない kind を止める", () => {
  const r = checkWith((j) => { j.relations[0].kind = "呼び出し"; });
  assert.equal(r.code, 1);
  assert.match(r.out, /のどれでもありません/);
});

test("種類「戻る」のほかの関連の輪を止める", () => {
  const r = checkWith((j) => {
    const a = j.relations.find((x) => x.kind === "受け渡し");
    j.relations.push({ ...a, from: a.to, to: a.from, output: a.output, kind: "次に使う" });
  });
  assert.equal(r.code, 1);
  assert.match(r.out, /輪になっています/);
});

test("種類「戻る」の輪は止めない", () => {
  const r = checkWith((j) => {
    const a = j.relations.find((x) => x.kind === "受け渡し");
    j.relations.push({ ...a, from: a.to, to: a.from, output: a.output, kind: "戻る" });
  });
  assert.notEqual(r.out.includes("輪になっています"), true, r.out);
});

test("流れの外から受け取るのに、つながる目的を挙げていない目的を止める", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-data-"));
  for (const f of fs.readdirSync(dataDir)) fs.copyFileSync(path.join(dataDir, f), path.join(dir, f));
  const p = path.join(dir, "目的.json");
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  // 目的の名前を 1 つに決めると、その目的の流れが変わったときに、このテストが古くなる。すべての目的の after を消す
  for (const g of goalsOf(j)) delete g.after;
  fs.writeFileSync(p, JSON.stringify(j));
  const r = spawnSync(process.execPath, [script, "--check"], { env: { ...process.env, CATALOG_DATA_DIR: dir }, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /after に挙げていません/);
});

test("流れのスキルの出力にない名前を finals に持つ目的を止める", () => {
  const r = checkWith((j) => { goalsOf(j).find((g) => g.name === "E2E テストを流す").finals = ["ない出力の名前"]; }, "目的.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /finals の/);
});

test("見本のファイル名も、見本を置かない理由もない出力を止める", () => {
  const r = checkWith((j) => { j.outputs["generating-specification-ledger"][1][3] = null; }, "スキルの出力.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /generating-specification-ledger の出力「仕様管理票\.html」が、見本のファイル名も、見本を置かない理由/);
});

test("見本のファイル名と、見本を置かない理由の両方がある出力を止める", () => {
  const r = checkWith((j) => { (j.noSample ??= {})["generating-specification-ledger"] = { ...j.noSample["generating-specification-ledger"], "仕様管理票.html": "理由" }; }, "スキルの出力.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /の両方を持っています/);
});

test("outputs にない出力の、見本を置かない理由を止める", () => {
  const r = checkWith((j) => { (j.noSample ??= {})["generating-specification-ledger"] = { ...j.noSample["generating-specification-ledger"], "ない出力": "理由" }; }, "スキルの出力.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /「ない出力」が、outputs にありません/);
});

test("種類の表にない kind の物を止める", () => {
  const r = checkWith((j) => { j.items[0].kind = "道具"; }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /物\.json の .+: 値を決める表にない値を持っています/);
});

test("工程の表にない工程に置いた物を止める", () => {
  const r = checkWith((j) => { const it = j.items.find((x) => x.phases.length); it.phases.push("設計"); }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /phases の「設計」: 値を決める表にない値を持っています/);
});

test("重なる id の物を止める", () => {
  const r = checkWith((j) => { j.items.push({ ...j.items[0] }); }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /名前か id が重なっています/);
});

test("全工程にも、どの工程にも置かれていない物を止める", () => {
  const r = checkWith((j) => { const it = j.items.find((x) => x.src !== "自作"); it.allPhases = false; it.phases = []; }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /全工程\(allPhases\)にも、どの工程\(phases\)にも置かれていません/);
});

test("印の字を持つのに見せ方を持たない出どころを止める", () => {
  const r = checkWith((j) => { j.srcs.find((s) => s.mark).look = null; }, "出どころ.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /出どころ\.json の .+: 項目の組み合わせが決まりに合いません/);
});

test("出どころ「外部製」の物が、取得元、版、ライセンスを持たないときは止める", () => {
  const r = checkWith((j) => {
    j.items.push({ id: "other-skill", kind: "スキル", src: "外部製", ja: "外部製のスキルの例", desc: "例", allPhases: true, views: [j.items[0].views[0]] });
  }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /は「外部製」ですが、取得元\(url\)がありません/);
  assert.match(r.out, /版\(ver\)がありません/);
  assert.match(r.out, /ライセンス\(license\)がありません/);
  assert.match(r.out, /ライセンスを確認した日\(licenseChecked\)がありません/);
  assert.match(r.out, /作者\(author\)がありません/);
  assert.match(r.out, /ライセンスの原文の URL\(licenseUrl\)がありません/);
});

test("出どころ「外部製」の物の url と licenseUrl が https の URL でないときは止める", () => {
  const r = checkWith((j) => {
    j.items.push({ id: "other-skill", kind: "スキル", src: "外部製", ja: "外部製のスキルの例", desc: "例", allPhases: true, views: [j.items[0].views[0]], url: "javascript:alert(1)", ver: "1.0.0", license: "MIT", licenseChecked: "2026-12-19", author: "例の作者", licenseUrl: "http://example.com/LICENSE" });
  }, "物.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /の url が、https:\/\/ で始まる URL ではありません/);
  assert.match(r.out, /の licenseUrl が、https:\/\/ で始まる URL ではありません/);
});

test("出どころ「外部製」の物が、取得元、版、ライセンスを持てば止めない", () => {
  const r = checkWith((j) => {
    j.items.push({ id: "other-skill", kind: "スキル", src: "外部製", ja: "外部製のスキルの例", desc: "例", allPhases: true, views: [j.items[0].views[0]], url: "https://example.com/a", ver: "1.0.0", license: "MIT", licenseChecked: "2026-12-19", author: "例の作者", licenseUrl: "https://example.com/LICENSE" });
  }, "物.json");
  assert.doesNotMatch(r.out, /「外部製」ですが/);
});

// ---- 見本の表示の部品を使う一覧 ----
// 部品のフォルダは、環境変数 SAMPLE_VIEWER_DIR か、公開の写し payload/skill-factory/.claude/skills/generating-skill-guide/assets/ とする
const viewerDir = process.env.SAMPLE_VIEWER_DIR || path.join(root, "payload/skill-factory/.claude/skills/generating-skill-guide/assets");
const listHtml = fs.readFileSync(path.join(root, "payload/スキルと規約の一覧.html"), "utf8");
const countOf = (text, part) => text.split(part).length - 1;

test("一覧の HTML が、部品の CSS と JS を 1 つずつ持つ", () => {
  const js = fs.readFileSync(path.join(viewerDir, "sample-viewer.js"), "utf8");
  const css = fs.readFileSync(path.join(viewerDir, "sample-viewer.css"), "utf8");
  assert.equal(countOf(listHtml, js), 1, "部品の JS が 1 回でない");
  assert.equal(countOf(listHtml, css), 1, "部品の CSS が 1 回でない");
  assert.ok(listHtml.includes("<style>\n" + css + "\n</style>"), "部品の CSS が別の <style> の要素にない");
  assert.ok(listHtml.includes("<script>\n" + js + "\n</script>"), "部品の JS が別の <script> の要素にない");
  assert.ok(listHtml.indexOf(js) < listHtml.indexOf("function preview("), "部品の JS が、使う側の JS より後にある");
});

test("見本の表示は SampleViewer.render が出し、<pre class=\"doc\"> と iframe を一覧の側で作らない", () => {
  assert.match(listHtml, /SampleViewer\.render\(body, data\)/);
  assert.equal(listHtml.includes('el("pre", "doc"'), false);
  assert.equal(listHtml.includes('el("iframe")'), false);
  assert.equal(listHtml.includes("bubble-ai"), false);
});

test("見本を選ぶ左のサイドバーが、手順ごとのまとまりを持ち、人の手順の頭が「人の手順」である", () => {
  assert.match(listHtml, /el\("nav", "pvs"\)/);
  assert.match(listHtml, /\.pvm\{[^}]*grid-template-columns:264px/);
  assert.match(listHtml, /el\("span", "pvg"\)/);
  assert.match(listHtml, /s\.no === "人" \? "人の手順" : "手順 " \+ s\.no/);
  assert.match(listHtml, /el\("span", "pvn", lastPart\(y\[1\]\)\)/);
  assert.equal(listHtml.includes('s.no + " " + y[1]'), false, "全部のパスをボタンに出している");
});

test("「HTML で保存」で作る HTML が、部品の CSS と JS を持つ", () => {
  // saveGoal は、ページ全体の写し(documentElement.cloneNode(true))から、データの要素だけを空にして作る
  const at = listHtml.indexOf("function saveGoal()"), save = listHtml.slice(at, listHtml.indexOf("setTimeout(function () { URL.revokeObjectURL", at));
  assert.match(save, /document\.documentElement\.cloneNode\(true\)/);
  assert.equal(/find\("style"\)|find\("script"\)|querySelectorAll\("(style|script)/.test(save), false, "style か script の要素を外している");
  assert.match(save, /outerHTML/);
  // 部品は <style> と <script> の要素としてページの中にあるので、写しにも入る
  const js = fs.readFileSync(path.join(viewerDir, "sample-viewer.js"), "utf8");
  assert.ok(listHtml.includes("<script>\n" + js + "\n</script>"));
});

test("目的の流れに、物.json の自作でない物(公式、本体)を置ける", () => {
  const r = checkWith((j) => { goalsOf(j).find((g) => g.name === "コミットと PR を作る").flow = ["commit-commands"]; }, "目的.json");
  assert.equal(r.code, 0, r.out);
});

test("目的の流れの名前が、folders にも物.json の自作でない物にもないときは止める", () => {
  const r = checkWith((j) => { goalsOf(j).find((g) => g.name === "コミットと PR を作る").flow = ["ない物の名前"]; }, "目的.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /物.json の自作でない物にもありません/);
});

test("カテゴリー target を持たない目的を止める", () => {
  const r = checkWith((j) => { delete goalsOf(j).find((g) => g.name === "コミットと PR を作る").target; }, "目的.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /目的「コミットと PR を作る」が、カテゴリー target を持っていません/);
});

test("targets にないカテゴリーを持つ目的を止める", () => {
  const r = checkWith((j) => { goalsOf(j).find((g) => g.name === "コミットと PR を作る").target = "ないカテゴリー"; }, "目的.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /カテゴリー「ないカテゴリー」が、targets にありません/);
});

test("カテゴリーの group が「開発」「開発の外」のどちらでもないときは止める", () => {
  const r = checkWith((j) => { j.targets[0].group = "その他"; }, "目的.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /group「その他」が、「開発」と「開発の外」のどちらでもありません/);
});

test("開発のカテゴリーの名前が、カテゴリー.json にないときは止める", () => {
  const r = checkWith((j) => { j.targets[0].name = "ない名前"; goalsOf(j).forEach((g) => { if (g.target === "仕様") g.target = "ない名前"; }); }, "目的.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /開発のカテゴリー「ない名前」が、カテゴリー.json にありません/);
});

test("目的を 1 件も持たないカテゴリーは、止めない", () => {
  const r = checkWith((j) => { j.targets.push({ name: "運用の仮", line: "", group: "開発の外" }); }, "目的.json");
  assert.equal(r.code, 0, r.out);
});

test("置き場所.json にない、名前に / を持たない出力を止める", () => {
  const r = checkWith((j) => { delete j.placements["checking-ui-against-design-md"]; }, "置き場所.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /置き場所.json に、スキル checking-ui-against-design-md の出力「指摘の一覧.json」の置き場所がありません/);
});

test("置き場所の型が 4 つのどれでもないときと、入力の項目がない「聞く」を止める", () => {
  const r = checkWith((j) => { const e = j.placements["checking-ui-against-design-md"]; e[0].type = "記載なし"; j.placements["fixing-ui-against-design-md"][2].item = ""; }, "置き場所.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /型「記載なし」が、聞く、既存を直す、決まった場所、聞かない のどれでもありません/);
  assert.match(r.out, /型「聞く」が、入力の項目 item を持っていません/);
});

test("サブカテゴリー stage を持たない目的と、stages にないサブカテゴリーを止める", () => {
  const r = checkWith((j) => { delete goalsOf(j)[0].stage; goalsOf(j)[1].stage = "ない段階"; }, "目的.json");
  assert.equal(r.code, 1);
  assert.match(r.out, /が、サブカテゴリー stage を持っていません/);
  assert.match(r.out, /サブカテゴリー「ない段階」が、stages にありません/);
});

// ---- 目的の絵 ----
test("目的.json にない名前の絵と、区画からはみ出す絵を止める", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-data-"));
  for (const f of fs.readdirSync(dataDir)) fs.copyFileSync(path.join(dataDir, f), path.join(dir, f));
  const item = { t: "paper", z: 1, x: 200, y: 80, w: 100, h: 120 };
  fs.writeFileSync(path.join(dir, "目的の絵.json"), JSON.stringify({ scenes: { "ない目的": { items: [item] }, "コミットと PR を作る": { items: [item] } } }));
  const r = spawnSync(process.execPath, [script, "--check"], { env: { ...process.env, CATALOG_DATA_DIR: dir }, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /「ない目的」という目的が、目的.json にありません/);
  assert.match(r.stderr, /区画からはみ出しています/);
});

test("絵は <symbol> に 1 回だけ置き、「使う順」の欄と「出力と置き場所を開く」のボタンがない", () => {
  const ids = [...listHtml.matchAll(/<symbol id="(sc-\d+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(listHtml.includes("使う順\")"), false);
  assert.equal(listHtml.includes("出力と置き場所を開く"), false);
});

test("架空の目的の絵が、出力の名前と合わないときと、最終的なアウトプットが絵に無いときは止める", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-data-"));
  for (const f of fs.readdirSync(dataDir)) fs.copyFileSync(path.join(dataDir, f), path.join(dir, f));
  const edit = (file, change) => { const p = path.join(dir, file), j = JSON.parse(fs.readFileSync(p, "utf8")); change(j); fs.writeFileSync(p, JSON.stringify(j)); };
  const id = JSON.parse(fs.readFileSync(path.join(dir, "物.json"), "utf8")).items.find((x) => x.src !== "自作" && x.id).id;
  edit("目的.json", (j) => j.goals.push({ name: "請求書を点検する", line: "架空の目的", target: j.targets[0].name, stage: j.stages[0].name, flow: [id] }));
  edit("スキルの出力.json", (j) => { j.outputs[id] = [["ファイル", "点検の報告.html", "報告", null], ["チャット", "直した請求書", "直した物", null]]; });
  edit("目的の絵.json", (j) => { j.scenes["請求書を点検する"] = { items: [{ t: "paper", z: 3, x: 50, y: 80, w: 100, h: 120, out: "点検の結果" }] }; });
  const r = spawnSync(process.execPath, [script, "--check"], { env: { ...process.env, CATALOG_DATA_DIR: dir }, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /「請求書を点検する」: 絵に描いた物「点検の結果」: 同じ名前の出力が無い/);
  assert.match(r.stderr, /「請求書を点検する」: 絵に描いた物「直した請求書」: 絵に入っていない/);
});

test("同じスキルの名前が、物の表と目的の流れで違うときは止める", () => {
  // 架空のスキルを足すために、リポジトリの写しを作る
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-repo-"));
  for (const d of ["payload", "scripts", "catalog"]) fs.cpSync(path.join(root, d), path.join(dir, d), { recursive: true });
  const rewrite = (file, edit) => { const p = path.join(dir, file); const j = JSON.parse(fs.readFileSync(p, "utf8")); edit(j); fs.writeFileSync(p, JSON.stringify(j)); };
  let folder;
  rewrite("scripts/skill-catalog.json", (j) => {
    folder = j.folders[0].dir;
    j.folders[0].skills.push({ name: "checking-invoices", ja: "請求書を点検する", cat: j.folders[0].groups?.[0].name });
  });
  rewrite("catalog/データ/物.json", (j) => { j.items.push({ ...j.items.find((x) => x.kind === "スキル" && x.src === "自作"), id: "checking-invoices", ja: "請求書を点検して、合わない行を出す" }); });
  const skill = path.join(dir, "payload", folder, ".claude/skills/checking-invoices");
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, "SKILL.md"), "---\nname: checking-invoices\ndescription: 請求書を点検する。\n---\n");
  const env = { ...process.env };
  delete env.CATALOG_DATA_DIR;
  const r = spawnSync(process.execPath, [path.join(dir, "scripts/build-skill-catalog.mjs"), "--check"], { env, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  const out = r.stdout + r.stderr;
  assert.equal(r.status, 1, out);
  assert.ok(out.includes("スキル checking-invoices の名前が 2 つあります") && out.includes("「請求書を点検して、合わない行を出す」") && out.includes("「請求書を点検する」"), out);
});

test("規約の札は、規約の md と同じフォルダに guide.html があるときに、案内のリンクを持つ", () => {
  assert.ok(fs.existsSync(path.join(root, "payload/skill-factory/.claude/rules/agent/guide.html")), "規約集 agent-rule の guide.html がない");
  assert.ok(listHtml.includes('"guides":["skill-factory/.claude/rules/agent/guide.html"]'), "規約集 agent-rule の札のデータが guide.html のパスを持たない");
  assert.ok(listHtml.includes('"案内を開く("'), "案内のリンクを作る JS がない");
});

test("goal-videos.json の、ない目的の名前と、payload にないファイルを止める", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goal-videos-"));
  const file = path.join(dir, "goal-videos.json");
  fs.writeFileSync(file, JSON.stringify({ videos: { "ない目的": { video: "videos/ない動画.mp4", poster: "videos/ない静止画.png", seconds: 1 } } }));
  const r = spawnSync(process.execPath, [script, "--check"], { env: { ...process.env, GOAL_VIDEOS_FILE: file }, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /「ない目的」という目的が、目的\.json にも外部ツール\.json にもありません/);
  assert.match(r.stdout + r.stderr, /ない動画\.mp4 が、payload にありません/);
});

test("関連するスキルの欄は、全行にスキル名を出し、折りたたまない", () => {
  assert.ok(listHtml.includes('el("code", "rid", n.s)'), "関連するスキルの行にスキル名を出す JS がない");
  assert.ok(!listHtml.includes("gp-more"), "関連するスキルの折りたたみが残っている");
});
