#!/usr/bin/env node
// 目的: references/返り値の確かめ.sql(書き出す.mjs で流す)のレビュアーの返り値の形、insert の置く先、定義のない CSS の変数、まとめた指摘の同じ直しの検証と、--retried で形の崩れたファイルがあるときの標準エラーの 2 行と、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: references/返り値の確かめ.sql、1 つ上の merge-findings.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { AJV_SKIP } = require("../../../共通/scripts/tests/ajv-skip.mjs");
if (AJV_SKIP) { console.log(`飛ばした: ${AJV_SKIP}`); process.exit(0); }
const { runSql } = require("./helper.mjs");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-check-findings-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
// 外れの行は標準エラーに出る。これまでの確かめが標準出力の行を見ていた書き方を保つため、標準出力に標準エラーを続けた文字列を stdout とする
// 引数の並び(--root、--css-vars、--bundles、--retried と、返り値のパス)を、決まりの入力に替える
const run = (args) => { const v = {}; const files = []; for (let i = 0; i < args.length; i++) { if (args[i] === "--retried") v.起動し直し = "1"; else if (args[i].startsWith("--")) v[args[i++]] = args[i]; else files.push(args[i]); }
  const r = runSql("返り値の確かめ.sql", { 変数: ["CSSの変数", v["--css-vars"]], 束: ["照合の束の一覧", v["--bundles"]] }, { 根: v["--root"], 返り値: files.length ? JSON.stringify(files) : undefined, 起動し直し: v.起動し直し }); return { status: r.status, stdout: r.stdout + r.stderr, stderr: r.stderr }; };
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (name, body) => { const p = path.join(D, name); fs.writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body)); return p; };
// 挙げた行のない束の返り値(判定が空)のファイルを書く
const rv = (name, findings) => w(name, { 判定: [], 指摘: findings });
const code = { rule_file: "DESIGN.md", rule_id: "Components-01", rule_line: 40, rule_viewpoint: "Components-01: ボタンは名前を持つ", file: "index.html", line: 12, quote: "<button>", occurrence: 1,
  rule_quote: "ボタンは名前を持つ", problem: "名前がない。", fix_before: "<button>", fix_after: '<button aria-label="x">', fix_reason: "読み上げのため。", decision_needed: false, checked_by: ["code"], kind: "replace", after_look: "見た目は変わらない" };
const screen = { ...code, url: "file:///a.html", width: [1440, 768, 375], selector: ".note", photo: ["写真/1-1440.png"], file_guessed: true };
const photo = { ...screen, width: 375, selector: "", photo: "写真/1-375.png", photo_area: "上から 2 つ目のカードの右下のボタン" };
const choice = { ...code, decision_needed: true, fix_after: ["a", "b"], after_look: ["a の見た目", "b の見た目"] };
const noCode = { ...photo, quote: "", fix_before: "", occurrence: 1, line: 0, file: "" };

const ok = run([rv("ok.json", [code, screen, photo, choice]), rv("empty.json", [])]);
t("形の合うファイルと空の配列は終了コード 0", ok.status === 0);
const missing = { ...code }; delete missing.quote;
const bad = run([rv("ok2.json", [code]), rv("bad.json", [missing])]);
t("項目が欠けると終了コード 1", bad.status === 1);
t("崩れたファイルのパスと理由を 1 行に出す", bad.stdout.includes("bad.json: /指摘/0/quote: 必須の欄がない。直し方: 欄を足す") && !bad.stdout.includes("ok2.json"));
t("JSON として読めないと終了コード 1", run([w("broken.json", "[{")]).status === 1);
t("配列でないと終了コード 1", run([w("obj.json", { unreadable: ["a"] })]).status === 1);
t("ないファイルは終了コード 1", run([path.join(D, "none.json")]).stdout.includes("ファイルがない"));
t("decision_needed が true で fix_after が文字列だと終了コード 1", run([rv("c.json", [{ ...code, decision_needed: true }])]).status === 1);
t("画面の指摘で selector がないと終了コード 1", run([rv("s.json", [{ ...screen, selector: undefined }])]).status === 1);
t("line が整数でないと終了コード 1", run([rv("l.json", [{ ...code, line: "12" }])]).status === 1);
t("rule_id が DESIGN.md の規則の番号の形でないと終了コード 1", run([rv("i.json", [{ ...code, rule_id: "規則 1" }])]).stdout.includes("/rule_id: "));
t("8 つの頭の語(Colors、Typography、Layout、Elevation、Shapes、Components、Motion、Accessibility)の rule_id は終了コード 0", run([rv("h.json", ["Colors", "Typography", "Layout", "Elevation", "Shapes", "Components", "Motion", "Accessibility"].map((h) => ({ ...code, rule_id: `${h}-01` })))]).status === 0);
t("古い形の日本語の節の名前の rule_id と、節の見出しの語のままの rule_id は終了コード 1", run([rv("o.json", [{ ...code, rule_id: "色-01" }])]).status === 1 && run([rv("o2.json", [{ ...code, rule_id: "Elevation & Depth-01" }])]).status === 1);
t("rule_line が 1 より小さいと終了コード 1", run([rv("r.json", [{ ...code, rule_line: 0 }])]).stdout.includes("/rule_line: "));
t("写真の指摘でない画面の指摘の selector が空だと終了コード 1", run([rv("e.json", [{ ...screen, selector: "" }])]).stdout.includes("selector が空"));
t("写真の指摘の photo_area が空だと終了コード 1", run([rv("p.json", [{ ...photo, photo_area: " " }])]).stdout.includes("/photo_area: "));
const noUrl = { ...code, photo_area: "右上" };
t("photo_area を持つのに url がないと終了コード 1", run([rv("u.json", [noUrl])]).stdout.includes("url を持たない"));
t("引用するコードのない画面の指摘(quote と fix_before が空、occurrence が 1、line が 0)は終了コード 0", run([rv("n.json", [noCode])]).status === 0);
t("引数がないと終了コード 2", run([]).status === 2);
const vars = w("vars.json", { root: "/p", vars: { "--gold": [{ file: "src/a.css", line: 1, value: "#d4af37" }], "--ink": [{ file: "src/a.css", line: 2, value: "#0a0510" }] }, insert_target: "src/a.css" });
const undef = run(["--css-vars", vars, rv("v1.json", [{ ...code, fix_after: "color: 'var(--neutral)';" }])]);
t("定義のない CSS の変数を書く案だけがあると終了コード 5 で、変数の名前を出す", undef.status === 5 && undef.stdout.includes("--neutral"));
t("定義のある変数と、案の中で定義した変数を書く案は終了コード 0", run(["--css-vars", vars, rv("v2.json", [{ ...code, fix_after: "color: var(--gold);" }, { ...choice, fix_after: ["background: var( --ink);", ":root { --new: #fff; } color: var(--new);"] }])]).status === 0);
t("決めてもらう指摘の 2 つ目の案だけが定義のない変数でも終了コード 5", run(["--css-vars", vars, rv("v3.json", [{ ...choice, fix_after: ["color: var(--gold);", "color: var(--warning);"] }])]).stdout.includes("案 2"));
t("形の崩れと定義のない変数が両方あると終了コード 1", run(["--css-vars", vars, rv("v4.json", [{ ...code, fix_after: "var(--x)" }]), rv("v5.json", [missing])]).status === 1);
t("--css-vars がないときは、定義のない変数を見ない", run([rv("v6.json", [{ ...code, fix_after: "color: var(--neutral);" }])]).status === 0);
t("CSS の変数の一覧の形でないと終了コード 2", run(["--css-vars", w("badvars.json", []), rv("v7.json", [code])]).status === 2);
const dups = (list) => require(path.join(__dirname, "..", "merge-findings.js")).duplicates(list).length;
const m1 = { ...code, weight: "直す", single: false, number: 1, line: 10, line_end: 12, fix_after: "color: var(--gold);" };
const m2 = { ...code, weight: "直す", single: false, number: 2, rule_id: "Colors-03", line: 12, line_end: 12, fix_after: " color:  var(--gold); " };
t("まとめた指摘で、同じファイルの重なる行に同じ直しの指摘が 2 件あると終了コード 1", dups([m1, m2]) === 1);
t("まとめた指摘で、行が重ならないか直しが違う指摘は終了コード 0", dups([m1, { ...m2, line: 13, line_end: 14 }, { ...m2, number: 3, fix_after: "color: var(--ink);" }]) === 0);
t("checked_by がないと終了コード 1", run([rv("cb1.json", [{ ...code, checked_by: undefined }])]).stdout.includes("/checked_by: "));
t("checked_by に code、measure、photo のほかの値があると終了コード 1", run([rv("cb2.json", [{ ...code, checked_by: ["eye"] }])]).status === 1 && run([rv("cb3.json", [{ ...code, checked_by: [] }])]).status === 1);
t("checked_by が measure と photo の画面の指摘は終了コード 0", run([rv("cb4.json", [{ ...photo, checked_by: ["measure", "photo"] }])]).status === 0);
const { valueKey } = require(path.join(__dirname, "..", "merge-findings.js"));
t("値の組の鍵は、セレクタや書き方が違っても、名前と値の組が同じなら同じ", valueKey("input::placeholder { color: var(--x); }") === valueKey("#a::placeholder, #b::placeholder { color: var(--x); }") && valueKey("fontSize: 14,") === valueKey("font-size: 14;"));
t("値の組の鍵は、入れ子の括弧の値を最後まで読み、値が違えば違う", valueKey("background: 'linear-gradient(180deg, var(--a) 0%, var(--b) 100%)',") !== valueKey("background: 'linear-gradient(180deg, var(--a) 0%, var(--c) 100%)',"));
t("まとめた指摘で、値の組が同じ案の集まりの重なる 2 件は終了コード 1", dups([{ ...m1, number: 1, line: 5, line_end: 5, fix_after: "font-size: 14;" }, { ...m1, number: 2, rule_id: "Colors-02", line: 5, line_end: 5, fix_after: "fontSize: 14," }]) === 1);
t("引用の中の 2 行に直す前の文がある指摘は、形の誤りとする", run([rv("two.json", [{ ...code, quote: "hideLoading(document.body);\n  });\n  done();\n  hideLoading(document.body);", fix_before: "hideLoading(document.body);" }])]).stdout.includes("2 行以上"));
const css = path.join(D, "app.css");
fs.writeFileSync(css, [":root {", "  --gold: #d4af37;", "}", ".a { color: red; }", ".b { color: red; }"].join("\n"));
const ins = { ...screen, file: css, file_guessed: false, quote: "", fix_before: "", line: 0, kind: "insert", insert_after: ":root {", fix_after: "#a::placeholder { color: var(--gold); }", checked_by: ["measure"] };
t("kind が insert で、insert_after の行が file にちょうど 1 回ある指摘は終了コード 0", run([rv("i1.json", [ins])]).status === 0);
t("insert_after が空の文字列(ファイルの末尾)の指摘は終了コード 0", run([rv("i2.json", [{ ...ins, insert_after: "" }])]).status === 0);
t("insert_after の行が file に 2 回あると終了コード 1", run([rv("i3.json", [{ ...ins, insert_after: ".a { color: red; }".replace(".a", ".b") }]), rv("i3b.json", [{ ...ins, insert_after: "  --gold: #d4af37;x" }])]).stdout.includes("0 回ある") && (() => { fs.appendFileSync(css, "\n:root {"); return run([rv("i4.json", [ins])]).stdout.includes("2 回ある"); })());
t("kind が insert で file がないと終了コード 1", run([rv("i5.json", [{ ...ins, file: path.join(D, "none.css") }])]).stdout.includes("がない"));
t("kind が insert で fix_before が空でないと終了コード 1", run([rv("i6.json", [{ ...ins, fix_before: "x" }])]).stdout.includes("fix_before が空の文字列でない"));
t("kind が insert で fix_after が空だと終了コード 1", run([rv("i7.json", [{ ...ins, fix_after: " " }])]).stdout.includes("fix_after が空"));
t("kind がないか replace と insert のほかの値だと終了コード 1", run([rv("i8.json", [{ ...code, kind: undefined }])]).stdout.includes("/kind: ") && run([rv("i9.json", [{ ...code, kind: "add" }])]).status === 1);
t("--root で、相対パスの file をプロジェクトのフォルダから読む", run(["--root", D, rv("i10.json", [{ ...ins, file: "app.css", insert_after: ".a { color: red; }" }])]).status === 0);
{
  const ok2 = rv("r1.json", [code]);
  const broken = rv("r2.json", [missing]);
  const again = run(["--css-vars", vars, "--retried", rv("r0.json", [{ ...code, fix_after: "color: var(--neutral);" }]), broken, ok2]);
  const first = again.stderr.split("\n")[0];
  t("--retried で形の崩れたファイルがあると終了コード 1 で、外れの行に続けて、標準エラーに理由とユーザーが次にすることの 2 行を出す", again.status === 1 && first === `${path.join(D, "r0.json")}: 1 件目の fix_after の案 1 が、定義のない CSS の変数 --neutral を書く。直し方: 案の CSS の変数を、CSS の変数の一覧にある名前に直す` && again.stderr.endsWith(`理由: レビュアーの返り値が、起動し直しても決めた形と違う(${again.stderr.split("\n").slice(0, 2).join(" / ")})。\nユーザーが次にすること: 突き合わせの委任の指示文を確かめてから、もう一度依頼する。\n`));
  t("--retried がないときは、形の崩れたファイルの外れの行だけを標準エラーに出し、理由の行を出さない", (() => { const r = run([broken]); return r.status === 1 && r.stderr.includes("直し方: ") && !r.stderr.includes("理由: "); })());
  const r3 = run(["--css-vars", vars, "--retried", rv("r3.json", [{ ...code, fix_after: "color: var(--neutral);" }])]);
  t("--retried で定義のない CSS の変数を書く案だけがあるときは、終了コード 5 のままで、理由の行を出さない", r3.status === 5 && !r3.stderr.includes("理由: "));
  t("--retried で形が合うときは終了コード 0", run(["--retried", ok2]).status === 0);
}
{
  // 案は全文で比べる(同じオブジェクトを持つだけの違うコードの直しを、同じ直しとしない)
  const sameFix = (a, b) => dups([a, b]) === 1;
  const base = { rule_id: "Colors-01", file: "a.css", line: 1, line_end: 1, quote: "x", occurrence: 1, fix_before: "x" };
  t("sameFix は、宣言だけが同じで全文の違う案を、同じ直しとしない", typeof sameFix === "function" && !sameFix({ ...base, fix_after: "const a = { color: 'red' };" }, { ...base, fix_after: "const b = { color: 'red' };" }) && sameFix({ ...base, fix_after: "color: red;" }, { ...base, fix_after: "  color:red" }));
}
{
  const bad = run([]);
  // 標準エラーが、「理由: 」の行と「ユーザーが次にすること: 」の行の 2 行を持つかを見る。
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
{
  // 引用の行の確かめ: --root があるとき、引用が file の line の行からの行にあるかを見る(推し量ったファイルと kind が insert の指摘は見ない)
  const src = path.join(D, "src.css");
  fs.writeFileSync(src, ["a {", "  color: red;", "  margin: 0;", "}"].join("\n"));
  const q = { ...code, file: src, line: 2, quote: "color: red;", fix_before: "color: red;" };
  t("引用が line の行にあるときは終了コード 0", run(["--root", D, rv("q1.json", [q])]).status === 0);
  const off = run(["--root", D, rv("q2.json", [{ ...q, line: 4 }])]);
  t("line が quote の行からずれると終了コード 1 で、直し方の行(line を quote がある行の番号に直す)を出す", off.status === 1 && off.stdout.includes("quote が") && off.stdout.includes("直し方: "));
  t("line がファイルの行の数を超えると終了コード 1", run(["--root", D, rv("q3.json", [{ ...q, line: 99 }])]).status === 1);
  t("推し量ったファイルの画面の指摘は、line がずれても見ない", run(["--root", D, rv("q4.json", [{ ...screen, file: src, file_guessed: true, line: 4, quote: "color: red;", fix_before: "color: red;" }])]).status === 0);
  t("--root がないときは、引用の行を見ない", run([rv("q5.json", [{ ...q, line: 4 }])]).status === 0);
}
{
  // 返り値は、挙げた行ごとの判定(「当たる」「当たらない」「決まらない」)と、挙げた行のほかの指摘を持つオブジェクトで、挙げた行のすべてに判定があるかを --bundles で確かめる。
  const src = path.join(D, "j", "page.css");
  fs.mkdirSync(path.dirname(src), { recursive: true });
  fs.writeFileSync(src, ["a {", "  text-align: center;", "  margin: 0;", "  color: red;", "}"].join("\n"));
  const rel = "j/page.css";
  const hits = [{ rule_id: "Colors-01", file: rel, line: 2, text: "text-align: center;" }, { rule_id: "Colors-01", file: rel, line: 3, text: "margin: 0;" }, { rule_id: "Layout-01", file: rel, line: 3, text: "margin: 0;" }];
  const bundles = w("bundles.json", [{ number: 1, code_rules: ["Colors-01"], screen_rules: "なし", files: [{ file: rel, sections: ["Colors"] }], hits, scoped: [] }, { number: 2, code_rules: [], screen_rules: "なし", files: [{ file: "x.css", sections: ["Colors"] }], hits: [], scoped: [] }]);
  const finding = { ...code, rule_id: "Colors-01", file: rel, line: 2, quote: "text-align: center;", fix_before: "text-align: center;", fix_after: "", occurrence: 1, kind: "replace", after_look: "見出しの文字は中央寄せのまま", other_changes: [[{ file: rel, before: "margin: 0;", occurrence: 1, after: "margin: 0 auto;" }]] };
  const answers = [
    { rule_id: "Colors-01", file: rel, line: 2, verdict: "当たる", reason: "CSS の寄せの指定で、見出しの HTML にクラスで書くほうへ移す。", finding },
    { rule_id: "Colors-01", file: rel, line: 3, verdict: "当たらない", reason: "決まりの対象の外の余白の指定。" },
    { rule_id: "Layout-01", file: rel, line: 3, verdict: "決まらない", reason: "規則の文だけでは決まらない。" },
  ];
  const good = { 判定: answers, 指摘: [] };
  const args = (name, body, extra = []) => ["--root", D, "--bundles", bundles, ...extra, w(name, body)];
  t("挙げた行のすべてに判定があり、前の文を消すだけの直し(fix_after が空)と、変更の組の 2 件目からの変更を持つ返り値は終了コード 0", run(args("1-1.json", good)).status === 0);
  const lost = run(args("1-2.json", { 判定: answers.slice(0, 2), 指摘: [] }));
  t("挙げた行の 1 件に答えがないと終了コード 1 で、答えがない行(規則の番号とファイルと行)を出す", lost.status === 1 && lost.stdout.includes("3 件のうち 1 件に答えがない") && lost.stdout.includes("Layout-01 j/page.css:3"));
  t("答えが 1 件もない返り値(判定が空)は終了コード 1", run(args("1-21.json", { 判定: [], 指摘: [] })).status === 1);
  t("挙げた行にない行に答えると終了コード 1", run(args("1-22.json", { 判定: [...answers, { rule_id: "Colors-01", file: rel, line: 4, verdict: "当たらない", reason: "対象の外。" }], 指摘: [] })).stdout.includes("挙げた行にない"));
  for (const [name, body] of [["1-23.json", [finding]], ["2-23.json", [finding]], ["2-24.json", []]]) t(`指摘だけの配列は、挙げた行があってもなくても、0 件でも、終了コード 1 で、直し方に決めた形を出す(${name})`, (() => { const r = run(args(name, body)); return r.status === 1 && r.stderr.includes("指摘だけの配列で") && r.stderr.includes('直し方: 返り値のファイルを {"判定": [<判定の配列>], "指摘": [<指摘の配列>]} の形で書き直す'); })());
  t("束に挙げた行がなければ、判定が空の返り値で終了コード 0(束 2)", run(args("2-1.json", { 判定: [], 指摘: [] })).status === 0);
  t("「当たる」の判定が finding を持たないと終了コード 1", run(args("1-1e.json", { 判定: [{ ...answers[0], finding: undefined }, answers[1], answers[2]], 指摘: [] })).stdout.includes("finding(今の指摘の欄)がない"));
  t("「当たらない」の判定が finding を持つと終了コード 1(指摘の欄を返すのは「当たる」のときだけ)", run(args("1-1f.json", { 判定: [answers[0], { ...answers[1], finding }, answers[2]], 指摘: [] })).stdout.includes("「当たる」でないのに finding がある"));
  t("verdict が 3 つの答えのどれでもないと終了コード 1", run(args("1-1g.json", { 判定: [answers[0], { ...answers[1], verdict: "たぶん当たる" }, answers[2]], 指摘: [] })).stdout.includes("/verdict: "));
  t("理由が空の判定は終了コード 1", run(args("1-1h.json", { 判定: [answers[0], { ...answers[1], reason: " " }, answers[2]], 指摘: [] })).stdout.includes("/reason: "));
  const noLook = { ...finding }; delete noLook.after_look;
  t("判定を持つ返り値の指摘が after_look(直したあとの見た目)を持たないと終了コード 1", run(args("1-1i.json", { 判定: [{ ...answers[0], finding: noLook }, answers[1], answers[2]], 指摘: [] })).stdout.includes("after_look"));
  t("変更の組の 2 件目からの変更の before がファイルにないと終了コード 1", run(args("1-1j.json", { 判定: [{ ...answers[0], finding: { ...finding, other_changes: [[{ file: rel, before: "padding: 9px;", occurrence: 1, after: "" }]] } }, answers[1], answers[2]], 指摘: [] })).stdout.includes("other_changes の変更の before"));
  t("変更の組の 2 件目からの変更の file がないと終了コード 1", run(args("1-1k.json", { 判定: [{ ...answers[0], finding: { ...finding, other_changes: [[{ file: "j/none.html", before: "x", occurrence: 1, after: "y" }]] } }, answers[1], answers[2]], 指摘: [] })).stdout.includes("j/none.html がない"));
  t("other_changes が案の数と違う数の配列だと終了コード 1", run(args("1-1l.json", { 判定: [{ ...answers[0], finding: { ...finding, other_changes: [[], []] } }, answers[1], answers[2]], 指摘: [] })).stdout.includes("案の数と同じ数"));
  t("挙げた行のほかに見つけた違反は、配列「指摘」に書いてよい", run(args("1-1m.json", { 判定: answers, 指摘: [{ ...code, rule_id: "Colors-01", file: rel, line: 4, quote: "color: red;", fix_before: "color: red;", fix_after: "color: var(--x);", after_look: "文字の色は変わらない" }] })).status === 0);
  t("前の文のない insert の直しの fix_after が空だと終了コード 1", run(["--root", D, rv("ins.json", [{ ...code, kind: "insert", file: rel, fix_before: "", insert_after: "a {", fix_after: "", after_look: "x" }])]).status === 1);
  t("前の文を消す replace の直しは、fix_after が空の文字列でも終了コード 0", run(["--root", D, rv("del.json", [{ ...code, file: rel, line: 4, quote: "color: red;", fix_before: "color: red;", fix_after: "" }])]).status === 0);
  t("after_look が空の文だと終了コード 1", run(["--root", D, rv("lk.json", [{ ...code, file: rel, line: 4, quote: "color: red;", fix_before: "color: red;", after_look: " " }])]).stdout.includes("/after_look: "));
}
process.exit(failed);
