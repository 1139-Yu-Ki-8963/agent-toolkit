#!/usr/bin/env node
// 目的: list-ui-files.js の調べる範囲の画面のファイルの列挙と --changed の列挙と、画面のファイルが 0 件のときの終了コード 1 と標準エラーの 2 行と、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の list-ui-files.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "list-ui-files.js");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-list-ui-files-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (rel, body = "x") => { const p = path.join(D, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); return p; };

["src/index.html", "src/a.tsx", "src/b.vue", "src/style.css", "src/c.scss", "src/tokens.json", "tailwind.config.js", "uno.config.ts", "views/show.erb", "src/page.astro", "src/d.less", ".cache/gen/x.js",
 "src/data.json", "src/readme.md", "node_modules/x/y.js", "dist/out.js", ".env.local", "src/secret.pem", "id_rsa", "credentials.json", "ui-check-results/2026-11-17-1200/theme.json", ".claude/skills/x/scripts/page.js", ".claude/skills/x/guide.html",
 "design-inventory-results/r1/theme.json", "design-decision-results/r1/theme.json", "design-system-results/r1/design-system.html", "design-system-results-old/page.html"].forEach((f) => w(f));

const all = run(["--root", D]);
const lines = all.stdout.trim().split("\n").map((l) => path.relative(D, l));
t("プロジェクト全体で終了コード 0", all.status === 0);
t("画面のファイルを列挙する", ["src/index.html", "src/a.tsx", "src/b.vue", "src/style.css", "src/c.scss", "src/tokens.json", "tailwind.config.js"].every((f) => lines.includes(f)));
t("設定の JSON にある、前の一覧になかった拡張子(.erb、.astro、.less)と値を決める設定のファイルの名前の形(uno.config.ts)も、同じに列挙する", ["views/show.erb", "src/page.astro", "src/d.less", "uno.config.ts"].every((f) => lines.includes(f)));
t("設定の JSON の「依存と作った物のフォルダ」の下を出さない", !lines.some((l) => l.startsWith(".cache")));
t("名前に token か theme のない .json と .md を出さない", !lines.includes("src/data.json") && !lines.includes("src/readme.md"));
t("飛ばすフォルダの下を出さない", !lines.some((l) => l.startsWith("node_modules") || l.startsWith("dist") || l.startsWith("ui-check-results")));
t("前のスキルの結果のフォルダ 3 つを飛ばす", !lines.some((l) => /^design-(inventory|decision|system)-results\//.test(l)));
t("結果のフォルダの名前の一覧で飛ばし、名前が似ているだけのフォルダは飛ばさない", lines.includes("design-system-results-old/page.html"));
t(".claude の下のスキルのスクリプトを画面のファイルにしない", !lines.some((l) => l.startsWith(".claude")));
t("秘密の情報のファイルを出さない", !lines.some((l) => /\.env|\.pem|id_rsa|credentials/.test(l)));
t("パスの名前の順に並ぶ", JSON.stringify(lines) === JSON.stringify([...lines].sort()));

const one = run(["--root", D, "--range", "src/a.tsx"]);
t("入口のファイルは 1 本だけ出す", one.status === 0 && one.stdout.trim().split("\n").length === 1 && one.stdout.includes("a.tsx"));

const dir = run(["--root", D, "--range", "src"]);
t("フォルダの範囲はその下だけを出す", dir.status === 0 && !dir.stdout.includes("tailwind.config.js") && dir.stdout.includes("index.html"));

const none = run(["--root", D, "--range", "src/readme.md"]);
t("画面のファイルが 0 件の範囲は終了コード 1 で、標準出力に何も出さず、標準エラーに範囲を持つ理由とユーザーが次にすることの 2 行を出す", none.status === 1 && none.stdout === "" && none.stderr === "理由: 範囲の中に、画面のファイルがありません。範囲: src/readme.md\nユーザーが次にすること: 画面のファイルがある範囲を書いて、もう一度依頼する。\n");

t("引数がないと終了コード 2", run([]).status === 2);
t("ない範囲は終了コード 2", run(["--root", D, "--range", "nothing"]).status === 2);
t("知らない引数は終了コード 2", run(["--root", D, "--oops"]).status === 2);

const G = path.join(D, "repo");
fs.mkdirSync(G);
const git = (...a) => spawnSync("git", ["-C", G, ...a], { encoding: "utf8" });
if (git("init", "-q").status !== 0) {
  console.log("飛ばした: git がないので、--changed のケースを流さない");
} else {
  git("config", "user.email", ["t", "example.com"].join("@")); git("config", "user.name", "t");
  fs.writeFileSync(path.join(G, "old.css"), "a"); fs.writeFileSync(path.join(G, "keep.css"), "a");
  git("add", "."); git("commit", "-qm", "init");
  fs.writeFileSync(path.join(G, "old.css"), "b");
  fs.mkdirSync(path.join(G, "new")); fs.writeFileSync(path.join(G, "new", "n.tsx"), "c");
  fs.writeFileSync(path.join(G, "staged.html"), "d"); git("add", "staged.html");
  fs.writeFileSync(path.join(G, ".env"), "SECRET");
  fs.mkdirSync(path.join(G, "ui-check-results", "r"), { recursive: true }); fs.writeFileSync(path.join(G, "ui-check-results", "r", "theme.json"), "{}");
  fs.mkdirSync(path.join(G, "pkg", "dist"), { recursive: true }); fs.writeFileSync(path.join(G, "pkg", "dist", "out.css"), "e");
  const ch = run(["--root", G, "--changed"]);
  const c = ch.stdout.trim().split("\n").map((l) => path.relative(G, l));
  t("--changed は変えたファイルとステージ済みと新しいファイルを出す", ch.status === 0 && ["old.css", "new/n.tsx", "staged.html"].every((f) => c.includes(f)));
  t("--changed は変えていないファイルと秘密の情報のファイルと結果のフォルダのファイルを出さない", !c.includes("keep.css") && !c.includes(".env") && !c.some((l) => l.startsWith("ui-check-results")));
  t("--changed は 2 段目より下の飛ばすフォルダの下のファイルも出さない", !c.includes("pkg/dist/out.css"));
  git("add", "-A"); git("commit", "-qm", "all");
  const zero = run(["--root", G, "--changed"]);
  t("--changed で変えたファイルが 0 件のときは終了コード 1 で、範囲を「変えたファイルだけ」とする 2 行を標準エラーに出す", zero.status === 1 && zero.stderr === "理由: 範囲の中に、画面のファイルがありません。範囲: 変えたファイルだけ\nユーザーが次にすること: 画面のファイルがある範囲を書いて、もう一度依頼する。\n");
  t("--changed は git のないフォルダで終了コード 2", run(["--root", path.join(D, "src"), "--changed"]).status === 2);
}
{
  const bad = run(["--知らない引数のテスト"]);
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
{
  const { isClassAttr } = require("../list-ui-files.js");
  t("クラスを組み立てる属性の名前の形は、大文字と小文字を区別せずに当てる([ngClass] と [class] を同じに扱う)", isClassAttr("[ngClass]") && isClassAttr("[class]") && isClassAttr("X-BIND:CLASS") && !isClassAttr("data-class"));
}
process.exit(failed);
