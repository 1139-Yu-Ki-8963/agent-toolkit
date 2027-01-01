#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 select-findings が、返事のファイルの形ごとに直す番号、直さない番号と理由、使う案(返事で案を選んでいないときも、案が 2 つ以上の指摘は、勧める案、なければ 1)、勧める案がなく案 1 にした番号を出して選んだ指摘の JSON に書くことと、勧める案を直す対象の json の結果ごとの 勧める案 から読むことと、一覧の HTML が作る文を終わり方によらず読むことと、一覧の版が合わない文と前の HTML が保存した形の承認を使わないことと、一覧にない番号と読み取れない返事で終了コード 1、引数と json と返事のファイルの誤りで終了コード 2 になり、止まるときに標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行を出すことを確かめる
// 引数: なし
// 読むもの: 1 つ上の 決まり/e2eを動かす.json の行 select-findings
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require("fs");
const { identitiesOf, listVersion } = require("../../../共通/scripts/sarif-findings.js");
const { toSarif } = require("../../../共通/scripts/tests/sarif-fixture.js");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "../../共通/scripts/shared", "e2eを動かす.mjs");
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-select-findings-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
const item = (number, weight, extra) => ({ number, weight, rule_file: "DESIGN.md", rule_id: "Colors-01", rule_line: 34, rule_viewpoint: "Colors-01: 本文の文字と背景の色の比は 4.5:1 以上とする", rule_quote: "本文の文字と背景の色の比は 4.5:1 以上とする", file: "a.css", line: number, quote: `q${number}`, occurrence: 1, fix_before: `q${number}`, fix_after: `r${number}`, fix_reason: "理由", decision_needed: false, ...extra });
const J = path.join(D, "指摘の一覧.json");
fs.writeFileSync(J, JSON.stringify(toSarif([item(1, "できれば直す"), item(2, "直す"), item(3, "直す"), item(4, "直す"), item(9, "できれば直す", { fix_after: ["a", "b"], decision_needed: true, recommended: 2 })])));
// 直さないと決めた指摘(5)と、別の決まりの指摘(6)と、前の回の写しのなくなった指摘(7)を持つ一覧
const JS = path.join(D, "状態の違う指摘.json");
fs.writeFileSync(JS, JSON.stringify(toSarif([item(2, "直す"), item(5, "直す", { status: "直さないと決めた" }), item(6, "直す", { status: "直さないと決めた箇所への、別の決まりの指摘" }), item(7, "直す", { status: "なくなった" })])));
const P = path.join(D, "写真の指摘.json");
fs.writeFileSync(P, JSON.stringify(toSarif([item(1, "直す"), item(2, "できれば直す", { rule_id: "Components-02", url: "http://localhost:3000/", width: [375], selector: "", photo: "写真/1-375.png", photo_area: "上から 2 つ目のカードの右下のボタン", file: "", line: 0, quote: "", fix_before: "", file_guessed: true })])));
let pass = 0, fail = 0, k = 0;
const OUT = path.join(D, "選んだ指摘.json");
// 返事の文を返事のファイルに書き、選んだ指摘の JSON のパスを 3 つ目の引数にして実行する(引数が 1 つのときは、そのまま渡す)
const call = (args) => { let a = args; if (args.length >= 2) { const f = path.join(D, `返事-${++k}.txt`); fs.writeFileSync(f, args[1]); a = [args[0], f, OUT, ...args.slice(2)]; } return spawnSync(process.execPath, [S, "select-findings", ...a], { encoding: "utf8" }); };
const t = (name, args, code, check) => { const r = call(args); let ok = r.status === code; if (ok && check) { try { ok = check(r.stdout); } catch { ok = false; } } if (ok) { pass++; console.log(`成功: ${name}`); } else { fail++; console.log(`失敗: ${name}(終了コード ${r.status}、出力 ${(r.stdout + r.stderr).trim()})`); } };
const is = (want) => (o) => JSON.stringify(JSON.parse(o)) === JSON.stringify(want);
t("「全部直して」は、すべての番号を重さの順に並べる", [J, "全部直して"], 0, is({ fix: [2, 3, 4, 1, 9], skip: [], plans: { 9: 2 } }));
t("選んだ指摘の JSON のファイルに、標準出力と同じ JSON を書く", [J, "1、3 を直して"], 0, (o) => JSON.stringify(JSON.parse(fs.readFileSync(OUT, "utf8"))) === o.trim());
t("「1、3 を直して。9 は案 2」は、番号と案を読み取る", [J, "1、3 を直して。9 は案 2"], 0, is({ fix: [3, 1, 9], skip: [], plans: { 9: 2 } }));
t("「4 は直さない(理由)」は、直さない番号と理由を読み取る", [J, "4 は直さない(独自のフォーカスの表示を持つため)"], 0, is({ fix: [], skip: [{ number: 4, reason: "独自のフォーカスの表示を持つため" }], plans: {} }));
t("「全部直して」と直さない番号を合わせると、直さない番号を除く", [J, "全部直して。4 は直さない（理由。）"], 0, is({ fix: [2, 3, 1, 9], skip: [{ number: 4, reason: "理由。" }], plans: { 9: 2 } }));
t("理由のない直さない番号は、理由を空にする", [J, "1 を直して、4 は直さない"], 0, is({ fix: [1], skip: [{ number: 4, reason: "" }], plans: {} }));
t("全角の数字と読点を読み取る", [J, "１，３を直して"], 0, is({ fix: [3, 1], skip: [], plans: {} }));
t("一覧にない番号は、終了コード 1 でその番号を出す", [J, "1、7 を直して"], 1, (o) => o.includes("一覧にない番号: 7"));
t("ない案は、終了コード 1", [J, "9 は案 3"], 1, (o) => o.includes("読み取れない返事: 9 は案 3"));
t("番号も「全部」もない返事は、終了コード 1", [J, "よろしく"], 1, (o) => o.includes("読み取れない返事: よろしく"));
t("file と quote と selector が空の写真の指摘も、番号で選ぶ", [P, "全部直して"], 0, is({ fix: [1, 2], skip: [], plans: {} }));
t("引数が 1 つは、終了コード 2", [J], 2);
t("読めない json は、終了コード 2", [path.join(D, "none.json"), "全部直して"], 2);
// 標準エラーの 2 行の形を確かめるため
{ const r = spawnSync(process.execPath, [S, "select-findings", J, path.join(D, "none.txt"), OUT], { encoding: "utf8" }); if (r.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(r.stderr)) { pass++; console.log("成功: ない返事のファイルは、終了コード 2 で 2 行を出す"); } else { fail++; console.log(`失敗: ない返事のファイル(終了コード ${r.status})`); } }
const J2 = path.join(D, "決めてもらう指摘が 2 件.json");
const twoDecisions = JSON.stringify(toSarif([item(1, "直す"), item(9, "直す", { fix_after: ["a", "b"], decision_needed: true, recommended: 2 }), item(10, "できれば直す", { fix_after: ["a", "b", "c"], decision_needed: true })]));
fs.writeFileSync(J2, twoDecisions);
// 調べ直しのフォルダの 調べ直しの結果.json は、その結果ごとの 勧める案 だけを読む(指摘の一覧.json の勧める案は読まない)
const R = path.join(D, "調べ直し-1");
fs.mkdirSync(R);
const J3 = path.join(R, "調べ直しの結果.json");
fs.writeFileSync(J3, JSON.stringify(toSarif([item(1, "直す"), item(9, "直す", { fix_after: ["a", "b"], decision_needed: true, recommended: 2 }), item(10, "できれば直す", { fix_after: ["a", "b", "c"], decision_needed: true, recommended: 3 })])));
t("「決めてもらう指摘は、勧める案で」は、一覧の JSON の結果ごとの 勧める案 を plans に入れる", [J, "全部直して。決めてもらう指摘は、勧める案で"], 0, is({ fix: [2, 3, 4, 1, 9], skip: [], plans: { 9: 2 }, no_recommended: [] }));
t("同じ文の「全部直して、勧める案で」も読む", [J, "全部直して、決めてもらう指摘は勧める案で"], 0, is({ fix: [2, 3, 4, 1, 9], skip: [], plans: { 9: 2 }, no_recommended: [] }));
t("番号で選んだ案は、勧める案より先に使う", [J, "全部直して。9 は案 1。ほかは勧める案で"], 0, is({ fix: [2, 3, 4, 1, 9], skip: [], plans: { 9: 1 }, no_recommended: [] }));
t("勧める案が一覧の JSON にない指摘は、案 1 にして no_recommended に出す", [J2, "全部直して。決めてもらう指摘は、勧める案で"], 0, is({ fix: [1, 9, 10], skip: [], plans: { 9: 2, 10: 1 }, no_recommended: [10] }));
t("調べ直しの結果.json のときは、調べ直しの結果.json の結果ごとの勧める案を使う", [J3, "全部直して。決めてもらう指摘は、勧める案で"], 0, is({ fix: [1, 9, 10], skip: [], plans: { 9: 2, 10: 3 }, no_recommended: [] }));
// 直す指摘の選択のファイル(承認の配列を持つ JSON)を返事のファイルにする。plans は { 番号: 案 } で、承認の fix の要素の plan にする。old は、前の一覧の版を持つ承認(追記だけで残る古い承認)を、先頭に足す
// 件は、番号に加えて、一覧の指紋と規則を持つ。番号が一覧にないときは、先頭の指摘の指紋と規則を持たせる
const selection = (jsonFile, over) => { const ids = identitiesOf(JSON.parse(fs.readFileSync(jsonFile, "utf8"))); const point = (number, rest = {}) => ({ ...(ids.find((x) => x.number === number) ?? ids[0]), number, ...rest }); const fix = (over.fix ?? []).map((number) => point(number, over.plans && over.plans[number] ? { plan: over.plans[number] } : {})); const approval = { 一覧: path.basename(jsonFile), 一覧の版: listVersion(fs.readFileSync(jsonFile)), 承認した日: "2026-12-17", fix, skip: (over.skip ?? []).map(({ number, ...rest }) => point(number, rest)), 選んだもの: "checking-ui-against-design-md のチャットの答え", ...over.extra }; const olds = over.old ? [{ ...approval, 一覧の版: "b".repeat(64), fix: [point(1)] }] : []; return JSON.stringify({ 承認: [...olds, approval] }); };
t("案を選んでいない返事でも、案が 2 つ以上の指摘は、勧める案、なければ 1 を plans に持ち、no_recommended は持たない", [J2, "全部直して"], 0, is({ fix: [1, 9, 10], skip: [], plans: { 9: 2, 10: 1 } }));
t("番号だけで頼んだ指摘も、案が 2 つ以上なら plans に番号を持つ", [J2, "10 を直して"], 0, is({ fix: [10], skip: [], plans: { 10: 1 } }));
t("選択のファイルで案を選んでいない指摘も、plans に番号を持つ", [J2, selection(J2, { fix: [1, 9, 10], plans: { 9: 1 } })], 0, is({ fix: [1, 9, 10], skip: [], plans: { 9: 1, 10: 1 } }));
t("「決めてもらう指摘は、案 2 で」は、決めてもらう指摘のすべてを案 2 にする", [J2, "全部直して。決めてもらう指摘は、案 2 で"], 0, is({ fix: [1, 9, 10], skip: [], plans: { 9: 2, 10: 2 } }));
t("「決めてもらう指摘は、案 3 で」で案 3 がない指摘は、終了コード 1", [J2, "全部直して。決めてもらう指摘は、案 3 で"], 1, (o) => o.includes("読み取れない返事: 9 は案 3"));
// 標準エラーが、理由と次にすることの 2 行を持つことを確かめるため
const two = (args, code) => { const r = call(args); const ok = r.status === code && /^理由: .+\nユーザーが次にすること: .+/m.test(r.stderr); if (ok) { pass++; console.log(`成功: 終了コード ${code} で、標準エラーに 2 行を出す(${args.length} 個の引数)`); } else { fail++; console.log(`失敗: 終了コード ${code} の 2 行(終了コード ${r.status}、標準エラー ${r.stderr.trim()})`); } };
two([J, "1、7 を直して"], 1);
two([J, "よろしく"], 1);
two([J], 2);
two([path.join(D, "none.json"), "全部直して"], 2);
t("選択のファイルの fix と skip(理由つき)と plans を使う", [J, selection(J, { fix: [2, 9], skip: [{ number: 4, reason: "独自の表示のため" }], plans: { 9: 2 } })], 0, is({ fix: [2, 9], skip: [{ number: 4, reason: "独自の表示のため" }], plans: { 9: 2 } }));
t("選択のファイルの「勧める案で」が true なら、一覧の JSON の勧める案を選んだ案にする", [J, selection(J, { fix: [9], extra: { 勧める案で: true } })], 0, is({ fix: [9], skip: [], plans: { 9: 2 }, no_recommended: [] }));
t("選択のファイルの承認の一覧の版が、今の一覧と違うと、承認を使わずに終了コード 1", [J, selection(J, { fix: [2], extra: { 一覧の版: "a".repeat(64) } })], 1);
t("一覧の版が今の一覧と合う承認が複数あるときは、最後の承認を使う(前の一覧の版の承認は使わない)", [J, selection(J, { fix: [2, 3], old: true })], 0, is({ fix: [2, 3], skip: [], plans: {} }));
t("選択のファイルの承認が、一覧の名前の違う承認だけのときは、終了コード 1", [J, selection(J, { fix: [2], extra: { 一覧: "調べ直しの結果.json" } })], 1);
t("直さないと決めた指摘(直さない記録との照合が「直さないと決めた」)は、「全部直して」に入れず、番号を書けば選べる", [JS, "全部直して"], 0, is({ fix: [2], skip: [], plans: {} }));
t("直さないと決めた指摘も、番号を書けば直す指摘に選べる", [JS, "5 を直して"], 0, is({ fix: [5], skip: [], plans: {} }));
t("別の決まりの指摘と、前の回の写しのなくなった指摘は、番号を書いても一覧にない番号になる", [JS, "6、7 を直して"], 1, (o) => o.includes("一覧にない番号: 6、7"));
// 指紋が、版の名前と 16 進 32 桁の形であることを確かめるため
t("選んだ指摘の中身.json に、直す番号と直さない番号の指摘の旧欄(ファイル、行、引用、規則、指紋)を書く", [J, "2 を直して。4 は直さない(理由)"], 0, () => { const c = JSON.parse(fs.readFileSync(path.join(D, "選んだ指摘の中身.json"), "utf8")); return c.length === 2 && c[0].number === 2 && c[1].number === 4 && c[0].file === "a.css" && c[0].line === 2 && c[0].quote === "q2" && c[0].rule_id === "Colors-01" && /^fileQuote\/v1:[0-9a-f]{32}$/.test(c[0].fingerprint) && c[0].rule_viewpoint.startsWith("Colors-01: "); });
t("選択のファイルに一覧にない番号があると、終了コード 1", [J, selection(J, { fix: [2, 7] })], 1, (o) => o.includes("一覧にない番号: 7"));
t("選択のファイルの件が指紋と規則を持たないと、承認を使わずに終了コード 1", [J, selection(J, { extra: { fix: [{ number: 2 }] } })], 1);
two([J, selection(J, { extra: { fix: [{ number: 2 }] } })], 1);
{
  // 番号 2 と、番号 3 の指紋の組は、どちらの値も一覧にあるが、別の指摘を指す
  const id = identitiesOf(JSON.parse(fs.readFileSync(J, "utf8"))).find((x) => x.number === 3);
  const r = call([J, selection(J, { extra: { fix: [{ ...id, number: 2 }] } })]);
  if (r.status === 1 && r.stderr.includes("/fix/0: 番号 2 の識別コードと規則が、一覧の指摘 2 と合わない(識別コードと規則が同じ指摘: 3)")) { pass++; console.log("成功: 番号と指紋が食い違う承認は、使わずに終了コード 1"); } else { fail++; console.log(`失敗: 番号と指紋が食い違う承認(終了コード ${r.status}、${r.stderr})`); }
  // 選んだ指摘が 0 件の返事は、3 つのファイルを書く前に、理由と次にすることの 2 行だけを出して止まる
  const FILES = ["選んだ指摘.json", "直す前の文.json", "選んだ指摘の中身.json"].map((x) => path.join(D, x));
  FILES.forEach((f) => fs.rmSync(f, { force: true }));
  const z = call([J, selection(J, {})]);
  if (z.status === 1 && z.stderr === "理由: 直す指摘も直さない指摘もない。\nユーザーが次にすること: 指摘の一覧にある番号か「全部直して」を書いて、もう一度返事をする。\n" && !FILES.some((f) => fs.existsSync(f))) { pass++; console.log("成功: 選んだ指摘が 0 件のときは、書かずに終了コード 1 と 2 行"); } else { fail++; console.log(`失敗: 選んだ指摘が 0 件(終了コード ${z.status}、${z.stderr})`); }
}
t("文の返事は、今までどおり読む(終わり方の記録がないとき)", [J, "2 を直して"], 0, is({ fix: [2], skip: [], plans: {} }));
// 終わり方が「修正まで」の一覧でも、文の返事と選択のファイルの両方を受け付ける
const E = path.join(D, "修正まで");
fs.mkdirSync(path.join(E, "照合の記録"), { recursive: true });
fs.copyFileSync(J, path.join(E, "指摘の一覧.json"));
fs.writeFileSync(path.join(E, "照合の記録", "確定した入力.json"), JSON.stringify({ 終わり方: "修正まで" }));
const EJ = path.join(E, "指摘の一覧.json");
t("「修正まで」の一覧でも、番号を直接書いた文の返事を読む", [EJ, "2 を直して"], 0, is({ fix: [2], skip: [], plans: {} }));
t("「修正まで」の一覧でも、選択のファイルは受け付ける", [EJ, selection(EJ, { fix: [2] })], 0, is({ fix: [2], skip: [], plans: {} }));
// 一覧の HTML が作る文(頭の行を持つ文)
const V = listVersion(fs.readFileSync(EJ)).slice(0, 12);
const head = (v) => `/work/x/結果 (1)。2/3-ui の指摘を直して。\n一覧の版: ${v}\n`;
t("貼られた文は、パスと版と理由の中の数字、丸括弧、句点を番号として読まない", [EJ, `${head(V)}1、2 を直して。\n9 は案 2。\n4 は直さない(3 を直して。(勧める案で)全部)。\n`], 0, is({ fix: [2, 1, 9], skip: [{ number: 4, reason: "3 を直して。(勧める案で)全部" }], plans: { 9: 2 } }));
t("改行が CRLF で、先頭に見えない文字(BOM)がある文も読む", [EJ, `\uFEFF${head(V)}2 を直して。\n`.split("\n").join("\r\n")], 0, is({ fix: [2], skip: [], plans: {} }));
t("理由の丸括弧の対が崩れた文は、行の最後の「)」までを理由にする", [EJ, "4 は直さない(顔文字 :) のまま)。\n1 を直して。"], 0, is({ fix: [1], skip: [{ number: 4, reason: "顔文字 :) のまま" }], plans: {} }));
t("版の行がない文で、パスのあとに番号があるときは、終了コード 1", [EJ, "/x/results の 1、3 の指摘を直して。9 は案 2。"], 1, (o) => o.includes("パスの行と分けて"));
t("理由の丸括弧が閉じない文は、終了コード 1", [EJ, "4 は直さない(あとで\n1 を直して。"], 1, (o) => o.includes("理由の丸括弧の対が合わない"));
t("一覧の版が今の一覧と合わない文は、使わずに終了コード 1 で理由を出す", [EJ, `${head("0".repeat(12))}1 を直して。`], 1, (o) => o.includes(`今の一覧の版 ${V} と合わない`));
two([EJ, `${head("0".repeat(12))}1 を直して。`], 1);
t("前の HTML が保存した形の承認(欄「選んだもの」がない)だけの選択のファイルは、終了コード 1", [EJ, selection(EJ, { fix: [2], extra: { 選んだもの: undefined } })], 1);
{
  const f = path.join(D, "返事-リンク.txt");
  fs.writeFileSync(f, "2 を直して");
  // 返事を読む途中の処理が誤りを投げるようにして、想定外の誤りを起こす
  const breaker = path.join(D, "誤りを起こす.js");
  fs.writeFileSync(breaker, 'String.prototype.normalize = () => { throw new Error("壊した"); };');
  const r = spawnSync(process.execPath, ["--require", breaker, S, "select-findings", J, f, OUT], { encoding: "utf8" });
  // 標準エラーが 2 行だけであることを確かめるため
  if (r.status === 2 && /^理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/.test(r.stderr)) { pass++; console.log("成功: 想定外の誤りも、終了コード 2 で 2 行を出す"); } else { fail++; console.log(`失敗: 想定外の誤り(終了コード ${r.status}、${r.stderr})`); }
  const link = path.join(D, "リンク");
  fs.symlinkSync(path.join(__dirname, '..', 'shared'), link, "dir");
  const l = spawnSync(process.execPath, [path.join(link, "e2eを動かす.mjs"), "select-findings", J, f, OUT], { encoding: "utf8" });
  if (l.status === 0 && is({ fix: [2], skip: [], plans: {} })(l.stdout)) { pass++; console.log("成功: シンボリックリンク越しに実行しても読む"); } else { fail++; console.log(`失敗: シンボリックリンク越し(終了コード ${l.status}、${l.stderr})`); }
}
// 直す前の文.json は、選んだ指摘の JSON と同じフォルダに、直す番号の行と直す前の文を書く
const BEFORE = path.join(D, "直す前の文.json");
const IJ = path.join(D, "追加する指摘.json");
fs.writeFileSync(IJ, JSON.stringify(toSarif([item(1, "直す"), item(2, "直す", { kind: "insert", fix_before: "" }), item(3, "直す", { fix_before: "" }), item(4, "直す")])));
t("直す前の文.json に、直す番号の行と直す前の文を書き、insert と空の直す前の文を入れない", [IJ, "全部直して"], 0, () => JSON.stringify(JSON.parse(fs.readFileSync(BEFORE, "utf8"))) === JSON.stringify({ 1: { line: 1, before: "q1" }, 4: { line: 4, before: "q4" } }));
{
  // 変更の組: 選んだ案の、2 件目からの変更(changes)と、直したあとの見た目(looks)を、直す番号ごとに渡す。選んだ案がないときは、勧める案、なければ案 1。
  const ch = (file, before, after) => ({ file, before, occurrence: 1, after });
  const CJ = path.join(D, "変更の組の指摘.json");
  fs.writeFileSync(CJ, JSON.stringify(toSarif([
    item(1, "直す", { fix_after: "", after_look: "見出しの文字は中央寄せのまま", other_changes: [[ch("index.html", "<h1>", '<h1 class="x-center">')]] }),
    item(2, "直す", { fix_after: ["a", "b"], decision_needed: true, recommended: 2, after_look: ["見た目 1", "見た目 2"], other_changes: [[], [ch("style.css", "x", "y")]] }),
    item(3, "直す"),
  ])));
  t("案が 1 つの指摘の changes と looks を、番号ごとに渡し、変更を持たない指摘は changes に入れない", [CJ, "1、3 を直して"], 0, (o) => { const v = JSON.parse(o); return JSON.stringify(v.changes) === JSON.stringify({ 1: [ch("index.html", "<h1>", '<h1 class="x-center">')] }) && JSON.stringify(v.looks) === JSON.stringify({ 1: "見出しの文字は中央寄せのまま" }); });
  t("案を選んだ決めてもらう指摘は、選んだ案の changes と looks を渡す(案 1 は変更なし、案 2 は変更あり)", [CJ, "2 は案 2"], 0, (o) => { const v = JSON.parse(o); return JSON.stringify(v.changes) === JSON.stringify({ 2: [ch("style.css", "x", "y")] }) && v.looks[2] === "見た目 2"; });
  t("案を選んだ案 1 の指摘は、changes を持たず、案 1 の looks を渡す", [CJ, "2 は案 1"], 0, (o) => { const v = JSON.parse(o); return v.changes === undefined && v.looks[2] === "見た目 1"; });
  t("案を選んでいない決めてもらう指摘は、勧める案(案 2)の changes と looks を渡す", [CJ, "2 を直して"], 0, (o) => { const v = JSON.parse(o); return v.changes[2][0].file === "style.css" && v.looks[2] === "見た目 2"; });
  t("選んだ指摘の中身.json の旧欄が、案ごとの other_changes と after_look を持つ", [CJ, "全部直して"], 0, () => { const c = JSON.parse(fs.readFileSync(path.join(D, "選んだ指摘の中身.json"), "utf8")); const one = c.find((x) => x.number === 1); return one.after_look === "見出しの文字は中央寄せのまま" && one.other_changes[0][0].before === "<h1>" && one.fix_after === ""; });
}
console.log(`合格 ${pass} 件、不合格 ${fail} 件`);
process.exit(fail ? 1 : 0);
