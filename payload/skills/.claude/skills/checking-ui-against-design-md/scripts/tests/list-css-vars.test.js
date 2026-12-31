#!/usr/bin/env node
// 目的: references/CSSの変数を集める.sql(書き出す.mjs で流す)のCSS の変数の定義を集めて置く先を決めることと、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: references/CSSの変数を集める.sql
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require("fs");
const path = require("path");
const { AJV_SKIP } = require("../../../共通/scripts/tests/ajv-skip.mjs");
if (AJV_SKIP) { console.log(`飛ばした: ${AJV_SKIP}`); process.exit(0); }
const { runSql } = require("./helper.mjs");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-list-css-vars-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (根, 先) => runSql("CSSの変数を集める.sql", {}, { 根, 先 });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (rel, body) => { const p = path.join(D, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); return p; };

w("src/assets/base.css", ":root {\n  --gold: #d4af37;\n  --line-soft: rgba(0, 0, 0, 0.1);\n}\n.card { color: var(--ink); }\n");
w("src/App.tsx", "const s = { '--accent': '#ff0000', color: 'var(--used-only)' }\nel.style.setProperty('--dynamic', 'red')\n");
w("node_modules/x/y.css", ":root { --hidden: #000; }\n");
w(".env.local", "--secret: x;\n");
w("src/readme.md", "--doc: #fff;\n");
w("mockups/a.html", "<style>:root { --mock: #000; }</style>\n");
w("e2e/docs/b.html", "<style>:root { --e2e: #000; }</style>\n");
w("src/__tests__/c.tsx", "const s = { '--in-test': 1 }\n");
w("src/Button.stories.tsx", "const s = { '--story': 1 }\n");
w("src/Button.test.ts", "const s = { '--unit': 1 }\n");
w("views/layout.erb", "<style>:root { --erb-accent: #123456; }</style>\n");
w("src/theme.less", ":root { --less-line: 1px; }\n");
w("fixtures/f.css", ":root { --fixture: #000; }\n");
w("src/Card.story.tsx", "const s = { '--story-one': 1 }\n");
w("src/vendor.min.css", ":root { --minified: #000; }\n");
const out = path.join(D, "vars.json");
const r = run(D, out);
t("終了コード 0", r.status === 0);
const v = r.status === 0 ? JSON.parse(fs.readFileSync(out, "utf8")).vars : {};
t(".css の :root の定義を、ファイル、行、値と読む", v["--gold"] && v["--gold"][0].file === "src/assets/base.css" && v["--gold"][0].line === 2 && v["--gold"][0].value === "#d4af37");
t("値の中の括弧と空白をそのまま読む", v["--line-soft"] && v["--line-soft"][0].value === "rgba(0, 0, 0, 0.1)");
t(".tsx の style のオブジェクトの '--名前': の定義を読む", v["--accent"] && v["--accent"][0].value === "#ff0000");
t("setProperty の定義を読む", v["--dynamic"] && v["--dynamic"][0].value === "red");
t("var(--名前) で使うだけの名前は定義にしない", !("--ink" in v) && !("--used-only" in v));
t("飛ばすフォルダ、秘密の情報のファイル、対象の外の拡張子を読まない", !("--hidden" in v) && !("--secret" in v) && !("--doc" in v));
t("テストやモックのフォルダ(mockups、e2e、docs、__tests__)と、*.test.*、*.spec.*、*.stories.* のファイルの定義を集めない", !["--mock", "--e2e", "--in-test", "--story", "--unit"].some((n) => n in v));
t("設定の JSON にある、前の一覧になかった拡張子(.erb、.less)の定義を、.css と同じに集める", v["--erb-accent"]?.[0].value === "#123456" && v["--less-line"]?.[0].value === "1px");
t("設定の JSON の「見本とテストのフォルダ」(fixtures)と「見本とテストのファイルの名前の形」(*.story.*、*.min.css)の定義を集めない", !["--fixture", "--story-one", "--minified"].some((n) => n in v));
t("標準出力に名前とファイルの数と置く先の CSS のファイルを出す", r.stdout.includes("集めた: 6 個の CSS の変数(4 本のファイル)。置く先の CSS のファイル: src/assets/base.css"));
const target = (files) => { const d = fs.mkdtempSync(path.join(D, "docs-")); for (const [f, n] of Object.entries(files)) fs.writeFileSync(path.join(d, f), "--a: 1;\n".repeat(n)); const o = path.join(D, "t.json"); return run(d, o).status === 0 ? JSON.parse(fs.readFileSync(o, "utf8")).insert_target : null; };
t("置く先の CSS のファイルは、.css と .scss のうち変数の定義が最も多いファイルとし、同じ数ならパスの名前の順で先のファイルとする", target({ "b.css": 1, "a.scss": 1, "x.tsx": 3 }) === "a.scss" && target({ "x.tsx": 1 }) === "");
t("書いた JSON は insert_target を持つ", r.status === 0 && JSON.parse(fs.readFileSync(out, "utf8")).insert_target === "src/assets/base.css");
t("引数がないと終了コード 2", run().status === 2);
t("ないフォルダは終了コード 2", run(path.join(D, "none"), out).status === 2);
{
  const bad = run(D);
  // 標準エラーが、「理由: 」の行と「ユーザーが次にすること: 」の行の 2 行を持つかを見る。
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
process.exit(failed);
