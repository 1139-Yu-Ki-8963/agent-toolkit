#!/usr/bin/env node
// 目的: search-violation-examples.js の違反の例から作る検索の形と、画面のファイルの行への当て方と、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の search-violation-examples.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { AJV_SKIP } = require("../../../共通/scripts/tests/ajv-skip.mjs");
if (AJV_SKIP) { console.log(`飛ばした: ${AJV_SKIP}`); process.exit(0); }
const S = path.join(__dirname, "..", "search-violation-examples.js");
const { patternsOf } = require(S);
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-search-violation-examples-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (rel, body) => { const p = path.join(D, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); return p; };
const hit = (bad, line) => patternsOf(bad).some((re) => re.test(line));

t("border-radius: 8px が borderRadius: 8, と border-radius: 8px; と borderRadius: '8px' に当たる", hit("`border-radius: 8px`", "  borderRadius: 8,") && hit("`border-radius: 8px`", "border-radius: 8px;") && hit("`border-radius: 8px`", "borderRadius: '8px'"));
t("color: #999999 が別の 16 進の色の color: '#a0522d', に当たる", hit("`color: #999999`", "  color: '#a0522d',"));
t("color: #999999 が backgroundColor と background-color に当たらない", !hit("`color: #999999`", "backgroundColor: '#fff'") && !hit("`color: #999999`", "background-color: #fff;"));
t("outline: none; が outline: 'none' と outline:none に当たる", hit("`outline: none;`", "outline: 'none',") && hit("`outline: none;`", "a{outline:none}"));
t("border-radius: 0 が borderRadius: 0.5 に当たらない", !hit("`border-radius: 0`", "borderRadius: 0.5,"));
t("値が 2 語以上の宣言が、引用符で囲んだ値に当たる", hit("`border: 1px dashed #aaaaaa`", "border: '1px dashed #eeddaa',"));
t("宣言でないコードは、空白をそろえた文字どおりの形で当たる", hit("`skewX(-20deg)`", "transform: 'skewX(-20deg)'") && hit("`\"FILL\" 1`", "fontVariationSettings: '\"FILL\"  1'"));
t("逆引用符の中のコードがない違反の例は検索の形を持たない", patternsOf("白の背景に薄い文字").length === 0);

const design = w("DESIGN.md", ["---", "version: alpha", "name: t", "colors:", "  primary: \"#0017C1\"", "---", "", "## Colors", "",
  "### Colors-01: 色はトークンで書く", "- 出典: S1 「x」", "- 重さ: 直す", "- 確かめる場所: コード", "- 合格の例: `color: var(--text)`", "- 違反の例: `color: #999999`", "",
  "### Colors-02: 文字と背景の比は 4.5:1 以上とする", "- 出典: S1 「y」", "- 重さ: 直す", "- 確かめる場所: 画面", "- 合格の例: a", "- 違反の例: `color: #999999`", "",
  "## Shapes", "", "### Shapes-01: 角の丸みは rounded.sm とする", "- 出典: S1 「z」", "- 重さ: 直す", "- 合格の例: `border-radius: 4px`", "- 違反の例: `border-radius: 8px`", ""].join("\n"));
const page = w("src/Page.tsx", ["const card = {", "  borderRadius: 8,", "  color: '#a0522d',", "}"].join("\n"));
const out = path.join(D, "hits.json");
const r = run(["--design", design, "--out", out, page]);
t("終了コード 0", r.status === 0);
const hits = r.status === 0 ? JSON.parse(fs.readFileSync(out, "utf8")) : [];
t("確かめる場所がコードの規則と、確かめる場所の行がない規則(コードと画面とする)の当たりを、規則の番号、ファイル、行、行の文で出す", hits.some((h) => h.rule_id === "Colors-01" && h.line === 3 && h.file === page && h.text === "color: '#a0522d',") && hits.some((h) => h.rule_id === "Shapes-01" && h.line === 2));
t("確かめる場所が画面の規則は検索しない", !hits.some((h) => h.rule_id === "Colors-02"));
t("標準出力に件数を出す", r.stdout.includes(`当たった: ${hits.length} 件`));
{
  const layout = w("Layout.md", ["---", "version: alpha", "name: t", "colors:", "  primary: \"#0017C1\"", "---", "", "## Layout", "",
    "### Layout-13: 登録の主要操作ボタンは画面下部中央に置く", "- 出典: S1 「x」", "- 重さ: 直す", "- 合格の例: a", "- 違反の例: ボタンを右に置く", ""].join("\n"));
  // 数千行の CSS の冒頭の指定と、ボタンを持たない要素の指定と、ボタンに当たらない値を混ぜる。
  const filler = Array.from({ length: 1000 }, (_, i) => `.list-${i} {\r\n  text-align: right;\r\n}`).join("\r\n");
  const css = w("big/common.css", `/* a { float: right; } */\r\n.a1 {\r\n  margin-top: 8px;\r\n  text-align: right !important;\r\n}\r\n@media (max-width: 600px) {\r\n  .wrap > .a2 td { float: right }\r\n}\r\n#a3, .none { justify-content: flex-end; }\r\n.a1 { margin: 0; }\r\n${filler}\r\n`);
  const form = w("big/edit.html", '<div class="x a1">\n  <div>\n    <span>a</span>\n  </div>\n  <button type="submit">登録</button>\n</div>\n<div class="list-1">文字</div>\n<table class="a2"><tr><td><input type="button" value="更新"></td></tr></table>\n');
  const tsx = w("big/Edit.tsx", "export const E = () => (\n  <div id=\"a3\">\n    <Button onClick={() => save()}>保存</Button>\n  </div>\n)\n");
  const o = path.join(D, "place.json");
  const p = run(["--design", layout, "--out", o, css, form, tsx]);
  const h = p.status === 0 ? JSON.parse(fs.readFileSync(o, "utf8")) : [];
  t("大きな CSS の冒頭の、ボタンを持つ要素の位置の指定を、使う場所と一緒に出す", h.some((x) => x.rule_id === "Layout-13" && x.file === css && x.line === 4 && x.text.includes("text-align: right") && x.text.includes("edit.html:1") && x.text.includes("登録")));
  t("@media の中と、id の指定も出し、ボタンを持たない要素とコメントと位置を決めない値は出さない", h.map((x) => x.line).join() === "4,7,9");
  const vue = w("big/Form.vue", '<template>\n  <div class="foot">\n    <button>登録</button>\n  </div>\n</template>\n<style scoped>\n.foot { align-items: flex-end; }\n</style>\n');
  const mod = w("big/a.module.css", ".actions {\n  justify-content: flex-end;\n}\n");
  const jsx = w("big/Mod.tsx", 'export const M = () => (\n  <div className={styles.actions}>\n    <button type="submit">更新</button>\n  </div>\n)\n');
  const screenRule = w("Screen.md", fs.readFileSync(layout, "utf8").replace("- 重さ: 直す", "- 重さ: 直す\n- 確かめる場所: 画面"));
  run(["--design", screenRule, "--out", o, vue, mod, jsx]);
  const more = JSON.parse(fs.readFileSync(o, "utf8"));
  t("確かめる場所が画面の規則でも出し、ファイルの中の <style> と CSS Modules の指定も出す", more.some((x) => x.file === vue && x.line === 7) && more.some((x) => x.file === mod && x.line === 2 && x.text.includes("Mod.tsx:2")));
  const foot = w("big/foot.css", ".foot { text-align: right; }\n");
  const back = w("big/back.html", '<!-- <div class="foot"><button>旧</button></div> -->\n<div class="foot"><button>戻る</button></div>\n');
  const arrow = w("big/arrow.tsx", 'export const A = () => (\n  <div onClick={() => x()} className="foot">\n    <button onClick={() => save()}>登録</button>\n  </div>\n)\n');
  run(["--design", layout, "--out", o, foot, back, arrow]);
  const two = JSON.parse(fs.readFileSync(o, "utf8"));
  t("同じクラスの使う場所を、ボタンの文字ごとに並べ、コメントの中は拾わず、属性の => で切れない", two.length === 1 && two[0].text.includes("back.html:2 のボタン「戻る」") && two[0].text.includes("arrow.tsx:2 のボタン「登録」") && !two[0].text.includes("旧"));
  const comp = w("Comp.md", fs.readFileSync(layout, "utf8").replace("## Layout", "## Components").replace("### Layout-13: 登録の主要操作ボタンは画面下部中央に置く", "### Components-01: 主要操作のボタンは画面下部中央に置く"));
  run(["--design", comp, "--out", o, foot, arrow]);
  t("規則が Components の節にあっても出す", JSON.parse(fs.readFileSync(o, "utf8")).some((x) => x.rule_id === "Components-01" && x.file === foot));
  const size = w("Size.md", fs.readFileSync(layout, "utf8").replace("登録の主要操作ボタンは画面下部中央に置く", "ボタンの高さは 44px 以上とする"));
  run(["--design", size, "--out", o, foot, arrow]);
  t("位置の語がないボタンの規則では出さない", JSON.parse(fs.readFileSync(o, "utf8")).every((x) => !x.text.includes("ボタンを持つ要素")));
  t("規則の文にボタンがない DESIGN.md では出さない", (() => { run(["--design", design, "--out", o, css, form]); return !JSON.parse(fs.readFileSync(o, "utf8")).some((x) => x.text.includes("ボタンを持つ要素")); })());
}
t("語 1 つだけの違反の例は、要素の名前、属性の名前、CSS の指定の名前として書かれた行だけに当たる", hit("`table`", "<table border=1>") && hit("`size`", '<input size="20">') && hit("`size`", ".a { size: 3 }") && hit("`size`", "<input size='4'>") && !hit("`table`", "the table is wide") && !hit("`size`", "const size = 3;") && !hit("`size`", "windowsize: 3"));
{
  const many = w("many/Many.css", Array.from({ length: 13 }, () => "  color: #999999;").join("\n") + "\n");
  const mo = path.join(D, "many.json");
  run(["--design", design, "--out", mo, many]);
  const mh = JSON.parse(fs.readFileSync(mo, "utf8")).filter((h) => h.rule_id === "Colors-01");
  t("1 つの規則が 1 つのファイルに当たる行は、上限なしですべて挙げる(13 行が 13 件になる)", mh.length === 13 && mh.every((h, i) => h.line === i + 1 && h.text === "color: #999999;"));
  const huge = w("many/Huge.css", Array.from({ length: 300 }, () => "  color: #999999;").join("\n") + "\n");
  run(["--design", design, "--out", mo, huge]);
  t("300 行が当たるファイルも、300 件すべて挙げる", JSON.parse(fs.readFileSync(mo, "utf8")).filter((h) => h.rule_id === "Colors-01").length === 300);
}
{
  // 合格の例の引用の文字の並びと、属性の名前にも当たる行を挙げる。
  const goodDesign = w("Good.md", ["---", "version: alpha", "name: t", "colors:", "  primary: \"#0017C1\"", "---", "", "## Colors", "",
    "### Colors-01: 本文の色は colors.text とする", "- 出典: S1 「x」", "- 決まりの対象: どの画面でも、本文の文字の色", "- 重さ: 直す", "- 確かめる場所: コード", "- 合格の例: `color: #1A1A1C;`", "- 違反の例: `color: #999999;`", "",
    "## Components", "", "### Components-01: 表は枠線を CSS で書く", "- 出典: S1 「y」", "- 重さ: 直す", "- 確かめる場所: コード", "- 合格の例: `<table class=\"grid\">`", "- 違反の例: `<table border=\"1\">`", ""].join("\n"));
  const mix = w("mix/Mix.html", ["<table class=\"grid\">", "<td style=\"font-size: 12px\">", "<table border=\"1\">", "<div class=\"grid\">"].join("\n"));
  const go = path.join(D, "good.json");
  run(["--design", goodDesign, "--out", go, mix]);
  const gh = JSON.parse(fs.readFileSync(go, "utf8"));
  t("合格の例の属性の名前(class)が書かれた行と、違反の例の属性の名前(border)が書かれた行を挙げる", gh.filter((h) => h.rule_id === "Components-01").map((h) => h.line).join() === "1,3,4");
  t("属性の名前がない行は挙げない", !gh.some((h) => h.rule_id === "Components-01" && h.line === 2));
  const css = w("mix/Mix.css", "a { color: #1A1A1C; }\nb { color: #999999; }\nc { margin: 0; }\n");
  run(["--design", goodDesign, "--out", go, css]);
  t("合格の例の CSS のプロパティと値が書かれた行と、違反の例の行の両方を挙げる", JSON.parse(fs.readFileSync(go, "utf8")).filter((h) => h.rule_id === "Colors-01").map((h) => h.line).join() === "1,2");
}
{
  const layout2 = w("Layout2.md", ["---", "version: alpha", "name: t", "colors:", "  primary: \"#0017C1\"", "---", "", "## Layout", "", "### Layout-13: 登録の主要操作ボタンは画面下部中央に置く", "- 出典: S1 「x」", "- 重さ: 直す", "- 合格の例: a", "- 違反の例: ボタンを右に置く", ""].join("\n"));
  const css2 = w("tpl/foot.css", ".foot { text-align: right; }\n");
  const long = "あ".repeat(70);
  const html = w("tpl/p.html", '<div class="foot"><input type="button" value="<tpl:msg key="login" />"></div>\n<div class="foot"><input type="submit" value="<%= t(\'save\') %>"></div>\n<div class="foot"><button>' + long + 'A</button></div>\n<div class="foot"><button>' + long + 'B</button></div>\n');
  const to = path.join(D, "tpl.json");
  run(["--design", layout2, "--out", to, css2, html]);
  const th = JSON.parse(fs.readFileSync(to, "utf8"));
  t("ボタンの value の中にテンプレートのタグがあっても、値の終わりの引用符まで読み、ボタンを持つ要素に当たる", th.length === 1 && th[0].text.includes('p.html:1 のボタン「<tpl:msg key="login" />」') && th[0].text.includes("p.html:2 のボタン「<%= t('save') %>」"));
  const html2 = w("tpl2/q.html", '<div class="foot"><button>' + long + 'A</button></div>\n<div class="foot"><button>' + long + 'B</button></div>\n');
  run(["--design", layout2, "--out", to, css2, html2]);
  const t2 = JSON.parse(fs.readFileSync(to, "utf8"))[0].text;
  t("ボタンの見分けは文字の全体で行い(先頭 60 文字が同じ 2 つを 2 件に数え)、表示だけを 60 文字に縮める", t2.includes("q.html:1 のボタン「" + long.slice(0, 60) + "」") && t2.includes("q.html:2 のボタン「" + long.slice(0, 60) + "」"));
  // 一覧になかった書き方(.erb と <?php ?> の区切り、クラスを組み立てる属性、{{ }} を持つ class の値、モジュールの参照、名前に button を持つ独自のタグ)を、class="foot" と <button> と同じに扱う。
  const shapes = [
    ['f1.erb', '<div class="foot" <%= raw(">") %>><button><%= t("a") %></button></div>\n'],
    ['f2.php', '<div class="foot" <?php echo "x>y" ?>><button>二</button></div>\n'],
    ['f3.html', '<div x-bind:class="open ? \'foot\' : \'\'"><button>三</button></div>\n'],
    ['f4.html', '<div class="wide {{ ok ? "foot" : "" }}"><button>四</button></div>\n'],
    ['f5.html', '<div [class.foot]="ok"><button>五</button></div>\n'],
    ['f6.html', '<div class:foot={ok}><button>六</button></div>\n'],
    ['f7.html', '<div class={styles.foot}><button>七</button></div>\n'],
    ['f8.html', '<div :class="$style.foot"><button>八</button></div>\n'],
    ['f9.html', '<div class="foot"><x-button variant="primary">九</x-button></div>\n'],
  ].map(([n, b]) => w(`shapes/${n}`, b));
  const so = path.join(D, "shapes.json");
  run(["--design", layout2, "--out", so, css2, ...shapes]);
  const st = JSON.parse(fs.readFileSync(so, "utf8"));
  t("一覧になかったテンプレートの区切りとクラスを組み立てる属性とボタンのタグを、今までの書き方と同じにボタンを持つ要素として出す", st.length === 1 && ["f1.erb:1", "f2.php:1", "f3.html:1"].every((x) => st[0].text.includes(x)));
  const one = (file) => { run(["--design", layout2, "--out", so, css2, file]); const r = JSON.parse(fs.readFileSync(so, "utf8")); return r.length === 1 && r[0].text.includes(`${path.basename(file)}:1 のボタン`); };
  t("{{ }} を持つ class の値、[class.x]、class:x、class={styles.x}、:class=\"$style.x\"、<x-button> の要素を、class=\"foot\" の <button> と同じに出す", shapes.slice(3).every(one));
  t("ボタンの文字の中の <% %> の区切りを、テンプレートのタグとして残す", one(shapes[0]) && (() => { run(["--design", layout2, "--out", so, css2, shapes[0]]); return JSON.parse(fs.readFileSync(so, "utf8"))[0].text.includes('ボタン「<%= t("a") %>」'); })());
}
t("引数が足りないと終了コード 2", run(["--design", design, page]).status === 2);
t("ない画面のファイルは終了コード 2", run(["--design", design, "--out", out, path.join(D, "none.tsx")]).status === 2);
{
  const bad = run(["--知らない引数のテスト"]);
  // 標準エラーが、「理由: 」の行と「ユーザーが次にすること: 」の行の 2 行を持つかを見る。
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
process.exit(failed);
