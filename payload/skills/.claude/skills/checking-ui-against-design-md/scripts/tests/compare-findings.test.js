#!/usr/bin/env node
// 目的: compare-findings.js の前の回の指摘と鍵で突き合わせて、直った、範囲の外、直さないと決めた、規則が消えた、新しく出た、残っているに分けることと、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の compare-findings.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "compare-findings.js");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-compare-findings-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8" });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const w = (rel, body) => { const p = path.join(D, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body)); return p; };
const f = (n, id, quote, file = "a.css") => ({ number: n, weight: "直す", single: false, rule_file: "DESIGN.md", rule_id: id, rule_line: 10, rule_viewpoint: `${id}: 規則の文`, file, line: n, quote, occurrence: 1,
  rule_quote: "q", problem: "p", fix_before: "b", fix_after: "a", fix_reason: "r", decision_needed: false });
const block = (id) => [`### ${id}: 規則の文`, "- 出典: S1 「x」", "- 重さ: 直す", "- 確かめる場所: コード", "- 合格の例: a", "- 違反の例: b", ""];
const design = w("DESIGN.md", ["---", "version: alpha", "name: t", "colors:", "  primary: \"#0017C1\"", "---", "", "## Overview", "", "## Colors", "", ...block("Colors-01"), "## Layout", "", ...block("Layout-01"),
  "## Components", "", ...block("Components-01"), ...block("Components-02"), "### Components-03: (消した規則)", "", "## Motion", "", ...block("Motion-01"), ...block("Motion-02"), "## Sources", "", "- S1: t の決まり(場所: rules.md、version: 0000)"].join("\n"));
const nfRow = (file, quote, rule, no = 1) => ({ 指摘の番号: no, ファイル: file, 行: 5, 引用: quote, 規則: rule, 理由: "決まりの外の画面" });
const notFix = w("直さないと決めた箇所の一覧.json", [nfRow("a.css", "margin:  0;", "Layout-01")]);
const R = path.join(D, "results");
const prev = w("results/指摘の一覧.json", [f(1, "Components-01", "outline: none;"), f(2, "Colors-01", "color: #999;"), f(3, "Layout-01", "height: 32px;"),
  f(4, "Colors-01", "color: #888;", "other.css"), f(5, "Layout-01", "margin: 0;"), f(6, "Components-03", "border: 0;"), f(10, "Motion-01", "transition: all;", "b.css")]);
w("results/調べ直し-2/調べ直しの結果.json", [f(7, "Motion-01", "x")]);
const cur = w("cur.json", [{ ...f(1, "Colors-01", "color: #999;"), line: 30, rule_line: 12 }, f(2, "Motion-02", "transition: all;"), f(3, "Components-02", "outline: 0;")]);
const out = path.join(D, "突き合わせた結果.json");
const args = ["--previous", prev, "--results", R, "--out", out, "--design", design, "--not-fix", notFix, "--checked", path.join(D, "src", "a.css"), "--checked", "b.css", cur];
const r = run(args);
t("終了コード 0", r.status === 0);
const x = r.status === 0 ? JSON.parse(fs.readFileSync(out, "utf8")) : {};
t("前にあって今なく、ほかの 3 つに当たらない指摘は直った", x.fixed.map((v) => v.number).join() === "1,3,10");
t("今回照合していないファイルの指摘は範囲の外", x.out_of_range.map((v) => v.number).join() === "4");
t("直さないと決めた箇所の一覧.json の同じファイルの同じ引用(空白の並びは 1 つにそろえる)と同じ規則に当たる指摘は直さないと決めた",x.not_fix.map((v) => v.number).join() === "5");
t("今の DESIGN.md にない規則と消した規則の指摘は規則が消えた", x.rule_removed.map((v) => v.number).join() === "6");
t("両方にある指摘は残っているで、番号を前のまま変えない", x.remaining.length === 1 && x.remaining[0].number === 2 && x.remaining[0].status === "残っている");
t("前になくて今ある指摘は新しく出たで、すべての回の最も大きい番号の続きを付ける", x.new.map((v) => v.number).join() === "11,12" && x.new.every((v) => v.status === "新しく出た"));
{
  const { compare } = require(S);
  const scope = { ruleIds: new Set(["Colors-01", "Layout-01"]), checked: ["a.css"], urls: [], notFix: [] };
  const one = (n, id, keys) => ({ ...f(n, id, "x"), line: 1, match_keys: keys });
  const joined = compare([one(1, "Colors-01", ["a"]), one(2, "Layout-01", ["b"])], [one(1, "Colors-01", ["a", "b"])], 2, scope);
  t("前の回の 2 件が 1 件にまとまっても、直ったにせず、前の回の番号を残す", joined.fixed.length === 0 && joined.remaining.length === 1 && joined.remaining[0].previous_numbers.join() === "2");
  const split = compare([one(1, "Colors-01", ["a", "b"])], [one(1, "Colors-01", ["a"]), one(2, "Layout-01", ["b"])], 1, scope);
  t("前の回の 1 件が 2 件に分かれたときは、新しく出たにせず、残っているにする", split.new.length === 0 && split.remaining.map((v) => v.number).join() === "1,2");
  t("分かれた 2 件目だけが、split_from に前の回の番号を持つ", split.remaining[0].split_from === undefined && split.remaining[1].split_from === 1);
  // assets/合格の条件.md の phase 7 の、番号についての 2 つの条件を確かめる。
  const passes = (previous, x) => {
    const before = previous.map((v) => v.number);
    const numbersOk = x.remaining.every((v) => (before.includes(v.number) && v.split_from === undefined) || before.includes(v.split_from));
    const seen = [...x.fixed, ...x.out_of_range, ...x.not_fix, ...x.rule_removed].map((v) => v.number)
      .concat(x.remaining.filter((v) => v.split_from === undefined).map((v) => v.number), x.remaining.flatMap((v) => v.previous_numbers || []));
    return numbersOk && before.every((n) => seen.filter((m) => m === n).length === 1) && seen.length === before.length;
  };
  const pair = compare([one(7, "Colors-01", ["a", "b"])], [{ ...one(1, "Colors-01", ["a"]), same_place_numbers: [2] }, { ...one(2, "Layout-01", ["b"]), same_place_numbers: [1] }], 9, scope);
  t("same_place_numbers を、付け直した番号に置き換える", pair.remaining.map((v) => `${v.number}:${v.same_place_numbers}`).join() === "7:10,10:7");
  const p2 = [one(1, "Colors-01", ["a"]), one(2, "Layout-01", ["b"])];
  t("2 件が 1 件にまとまる場合は、合格の条件に合う", passes(p2, joined));
  t("1 件が 2 件に分かれる場合は、合格の条件に合う", passes([one(1, "Colors-01", ["a", "b"])], split));
  const p3 = [one(1, "Colors-01", ["a", "b"]), one(2, "Layout-01", ["c"]), one(3, "Colors-01", ["d"]), one(4, "Layout-01", ["e"])];
  const both = compare(p3, [one(1, "Colors-01", ["a"]), one(2, "Layout-01", ["b"]), one(3, "Colors-01", ["c", "d"])], 4, scope);
  t("分かれる、まとまる、直ったが同時に起きても、合格の条件に合う", passes(p3, both) && both.remaining.map((v) => v.number).join() === "1,5,2" && both.fixed.map((v) => v.number).join() === "4");
}
const s = r.status === 0 ? JSON.parse(r.stdout) : {};
t("4 つに分けた番号と残りの件数を標準出力に出す", s.fixed.join() === "1,3,10" && s.out_of_range.join() === "4" && s.not_fix.join() === "5" && s.rule_removed.join() === "6" && s.remaining_count === 3);
const scr = { ...f(8, "Colors-01", ""), url: "http://localhost/a", width: 375, selector: ".x", photo: "p.png", file_guessed: true };
const sp = w("s/p.json", [scr]);
const so = (u) => { const o = path.join(D, `s-${u.length}.json`); run(["--previous", sp, "--results", path.join(D, "s"), "--out", o, "--design", design, ...u, w("s/c.json", [])]); return JSON.parse(fs.readFileSync(o, "utf8")); };
t("画面の指摘は、URL が今回の画面の URL にあれば直った、なければ範囲の外", so(["--url", "http://localhost/a"]).fixed.length === 1 && so([]).out_of_range.length === 1);
const ph = { ...scr, selector: "", photo_area: "右上の閉じるボタン" };
const pnf = w("ph/nf.json", [nfRow("", "http://localhost/a の 右上の閉じるボタン", "Colors-01")]);
const po = path.join(D, "ph.json");
run(["--previous", w("ph/p.json", [ph]), "--results", path.join(D, "ph"), "--out", po, "--design", design, "--not-fix", pnf, "--url", "http://localhost/a", w("ph/c.json", [])]);
t("写真の指摘は、引用が「<url> の <写真の中の場所>」の行で直さないと決めたに入る", JSON.parse(fs.readFileSync(po, "utf8")).not_fix.length === 1);
const e = run(["--previous", w("e/p.json", []), "--results", path.join(D, "e"), "--out", path.join(D, "e.json"), "--design", design, w("e/c.json", [])]);
const ex = e.status === 0 ? JSON.parse(fs.readFileSync(path.join(D, "e.json"), "utf8")) : {};
t("両方が 0 件なら、すべて 0 件で、直さないと決めた箇所の一覧がなくても終了コード 0", e.status === 0 && ex.fixed.length === 0 && ex.new.length === 0 && ex.remaining.length === 0);
t("前の回の json がないと終了コード 2", run(["--previous", path.join(D, "none.json"), "--results", R, "--out", out, "--design", design, cur]).status === 2);
t("--design がないと終了コード 2", run(["--previous", prev, "--results", R, "--out", out, cur]).status === 2);
t("引数が足りないと終了コード 2", run(["--previous", prev, cur]).status === 2);
const rd = path.join(D, "root");
const absPrev = w("r/p.json", [{ ...f(20, "Colors-01", "color: #999;"), file: path.join(rd, "src", "a.css") }]);
const ro = path.join(D, "r.json");
run(["--previous", absPrev, "--results", path.join(D, "r"), "--out", ro, "--design", design, "--root", rd, "--checked", path.join(rd, "src", "a.css"), w("r/c.json", [{ ...f(1, "Colors-01", "color: #999;"), file: "src/a.css" }])]);
const rx = JSON.parse(fs.readFileSync(ro, "utf8"));
t("--root で、前の回の絶対パスと今の回の相対パスの同じ指摘を残っているにする", rx.remaining.length === 1 && rx.remaining[0].number === 20 && rx.new.length === 0 && rx.fixed.length === 0);
const mk = (n, id, quote) => ({ ...f(n, id, quote), match_keys: [JSON.stringify(["code", id, "a.css", quote, 1]), JSON.stringify(["code", id, "a.css", "other;", 1])] });
const mo = path.join(D, "mk.json");
run(["--previous", w("mk/p.json", [mk(30, "Colors-01", "color: #999;")]), "--results", path.join(D, "mk"), "--out", mo, "--design", design, "--checked", "a.css", w("mk/c.json", [f(1, "Colors-01", "other;")])]);
t("match_keys のどれかが重なれば、引用の違う指摘を残っているにする", JSON.parse(fs.readFileSync(mo, "utf8")).remaining.length === 1);
const rel = { ...f(40, "Components-03", "border: 0;"), related_rules: [{ rule_id: "Layout-01", rule_line: 3, rule_viewpoint: "Layout-01: 規則の文", rule_quote: "q", weight: "直す" }] };
const ko = path.join(D, "ko.json");
run(["--previous", w("ko/p.json", [rel]), "--results", path.join(D, "ko"), "--out", ko, "--design", design, "--checked", "a.css", w("ko/c.json", [])]);
t("主の規則が消えても、related_rules の規則が今の DESIGN.md にあれば、規則が消えたにしない", JSON.parse(fs.readFileSync(ko, "utf8")).fixed.length === 1);
const nf = w("nf2.json", [nfRow("a.css", "border: 0;", "Layout-01")]);
const no = path.join(D, "no.json");
run(["--previous", w("no/p.json", [rel]), "--results", path.join(D, "no"), "--out", no, "--design", design, "--not-fix", nf, "--checked", "a.css", w("no/c.json", [])]);
t("直さないと決めた箇所の一覧の規則が related_rules の規則に当たれば、直さないと決めたにする", JSON.parse(fs.readFileSync(no, "utf8")).not_fix.length === 1);
{
  // 同じファイルの同じ引用で、規則が違う指摘は、直さないと決めた箇所への別の決まりの指摘に分け、前の規則と理由を付ける。
  const oo = path.join(D, "oo.json");
  const oprev = w("oo/p.json", [f(60, "Components-01", "<div class=\"btn-area\">"), f(61, "Components-01", "<div class=\"btn-area\">", "z.css"), { ...f(62, "Components-01", "x"), url: "http://localhost/a" }]);
  const orow = nfRow("a.css", "<div  class=\"btn-area\">", "Layout-30");
  run(["--previous", oprev, "--results", path.join(D, "oo"), "--out", oo, "--design", design, "--not-fix", w("oo/nf.json", [orow]), "--checked", "a.css", "--checked", "z.css", "--url", "http://localhost/a", w("oo/c.json", [])]);
  const ox = JSON.parse(fs.readFileSync(oo, "utf8"));
  t("規則が違っても、同じファイルの同じ引用なら別の決まりの指摘に当て、直さないと決めたには入れない", ox.not_fix_other_rule.map((v) => v.number).join() === "60" && ox.not_fix.length === 0);
  t("別の決まりの指摘は、status と、前に直さないと決めた規則と理由と、今回の規則を持つ", ox.not_fix_other_rule[0].status === "直さないと決めた箇所への、別の決まりの指摘" && ox.not_fix_other_rule[0].not_fix_rule === "Layout-30" && ox.not_fix_other_rule[0].not_fix_reason === "決まりの外の画面" && ox.not_fix_other_rule[0].rule_id === "Components-01");
  t("別のファイルの同じ引用は当てず、直ったにする", ox.fixed.map((v) => v.number).join() === "61,62");
  const oo2 = path.join(D, "oo2.json");
  run(["--previous", w("oo/p2.json", ox.not_fix_other_rule), "--results", path.join(D, "oo"), "--out", oo2, "--design", design, "--checked", "a.css", w("oo/c2.json", [])]);
  t("前の回の一覧の、別の決まりの指摘の status を持つ件は、突き合わせの相手にしない", JSON.parse(fs.readFileSync(oo2, "utf8")).fixed.length === 0);
  const emp = w("oo/empty.json", "");
  const oo3 = path.join(D, "oo3.json");
  run(["--previous", oprev, "--results", path.join(D, "oo"), "--out", oo3, "--design", design, "--not-fix", emp, "--checked", "a.css", "--checked", "z.css", "--url", "http://localhost/a", w("oo/c3.json", [])]);
  t("直さないと決めた箇所の一覧.json が空のファイルなら 0 件として扱う", JSON.parse(fs.readFileSync(oo3, "utf8")).fixed.length === 3);
}
const insF = (n, fa) => ({ ...f(n, "Colors-01", ""), kind: "insert", file: "src/app.css", fix_before: "", insert_after: "}", fix_after: fa });
const io = path.join(D, "ins.json");
run(["--previous", w("ins/p.json", [insF(50, "#a::placeholder { color: var(--x); }")]), "--results", path.join(D, "ins"), "--out", io, "--design", design, "--checked", "src/app.css", w("ins/c.json", [insF(1, "  #a::placeholder {\n    color: var(--x);\n  }")])]);
t("kind が insert の指摘は、置く先のファイルと insert_after で突き合わせ、残っているにする", JSON.parse(fs.readFileSync(io, "utf8")).remaining.length === 1);
{
  const bad = run(["--知らない引数のテスト"]);
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
{
  // 直した行.json があるときの fixed_line、new_on_fixed_lines、not_found_again
  const dir = path.join(D, "fx");
  const pv = w("fx/指摘の一覧.json", [{ ...f(1, "Colors-01", "color: #999;", "a.css"), line: 10 }, { ...f(2, "Colors-01", "color: #888;", "a.css"), line: 40 }, { ...f(3, "Layout-01", "gap: 1px;", "a.css"), line: 60 }]);
  const record = (target, numbers) => w("fx/直した行.json", { target, fixed_numbers: numbers, files: [{ path: path.join(D, "src", "a.css"), file: "a.css", lines: [[20, 22]] }] });
  const cur2 = w("fx/cur.json", [{ ...f(1, "Colors-01", "new1;", "a.css"), line: 21, line_end: 21 }, { ...f(2, "Colors-01", "new2;", "a.css"), line: 30 }, { ...f(3, "Colors-01", "", "a.css"), url: "http://localhost/", file: "", line: 0 }]);
  const o = path.join(D, "fx", "out.json");
  const go = () => { const r2 = run(["--previous", pv, "--results", dir, "--out", o, "--design", design, "--checked", "a.css", "--url", "http://localhost/", cur2]); return { r2, x: JSON.parse(fs.readFileSync(o, "utf8")), out: r2.stdout }; };
  record(pv, [1]);
  let g = go();
  t("新しく出た指摘は、行の範囲が直した行と重なるときだけ fixed_line が true で、file のない画面の指摘は false", g.x.new.length === 3 && g.x.new[0].fixed_line === true && g.x.new[1].fixed_line === false && g.x.new[2].fixed_line === false);
  t("new_on_fixed_lines と new_on_other_lines に、新しく出た番号を分ける", JSON.stringify(g.x.new_on_fixed_lines) === JSON.stringify([g.x.new[0].number]) && g.x.new_on_other_lines.length === 2 && JSON.parse(g.out).new_on_fixed_lines.length === 1);
  t("直した番号にない指摘は、直ったにせず、前の回の番号のまま残っているにして not_found_again を付ける", g.x.fixed.map((v) => v.number).join() === "1" && g.x.remaining.filter((v) => v.not_found_again === true).map((v) => v.number).join() === "2,3");
  // 直しのスキルは、直しの案が file を持たないときに file を空の文字列で書く。そのときは path で行の範囲を比べる
  w("fx/直した行.json", { target: pv, fixed_numbers: [1], files: [{ path: path.join(D, "a.css"), file: "", lines: [[20, 22]] }] });
  g = go();
  t("直した行.json の file が空のときは、path で比べて fixed_line を付ける", g.x.new[0].fixed_line === true);
  record(path.join(D, "別の一覧.json"), [1]);
  g = go();
  t("target が前の回の一覧と違う記録は使わず、直した行を持たない扱いにする", g.x.new.every((v) => v.fixed_line === false) && g.x.fixed.length === 3 && g.x.remaining.every((v) => v.not_found_again === undefined));
}
process.exit(failed);
