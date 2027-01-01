#!/usr/bin/env node
// 目的: sarif-findings.js が、直す対象の一覧を回の数(数で比べる)で決め、一覧の版を sha256 の 16 進 64 桁で出し、SARIF の結果 1 件から旧欄(file、line、quote、rule_viewpoint、fix_before、related_rules、画面の欄、status)を作り、承認の配列から一覧の版と一覧の名前が合う最後の承認を決めることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の sarif-findings.js と、sarif-fixture.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
require('../../../共通/scripts/tests/テストの準備.js');
const スキル = require('../スキル.js');
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { findTarget, listVersion, readSarif, fingerprintIn, fingerprintHash, identitiesOf, identityLinks, today } = require("../../../共通/scripts/sarif-findings.js");
const { toSarif, legacyItem } = require("./sarif-fixture.js");

// 決まり/まとめ.sql/指摘の旧欄.sql を、表の手順 {"SQL": …, "渡す": …} と同じ入れ方で動かし、出力 found の list を返す
function toFindings(sarif) {
  const { openSqlite, register } = require("../../../共通/scripts/shared/確かめる.mjs");
  const db = openSqlite(":memory:");
  register(db, process.cwd());
  try {
    db.exec("CREATE TABLE 値(名前 TEXT PRIMARY KEY, 中身 TEXT)");
    db.prepare("INSERT INTO 値 VALUES(?, ?)").run("text", JSON.stringify(JSON.stringify(sarif)));
    db.exec(スキル.readSql(path.join(__dirname, "..", "..", "..", "共通", "scripts", "決まり/まとめ.sql/指摘の旧欄.sql")));
    const found = JSON.parse(db.prepare("SELECT 値 FROM 出力 WHERE 名前 = 'found'").get().値);
    if (found.why) throw new Error(found.why);
    return found.list;
  } finally { db.close(); }
}
// 決まり/まとめ.sql/承認を選ぶ.sql を、表の手順 {"SQL": …, "渡す": …} と同じ入れ方で動かし、出力 chosen を返す
function chooseApproval(sel, version, name) {
  const { openSqlite, register } = require("../../../共通/scripts/shared/確かめる.mjs");
  const db = openSqlite(":memory:");
  register(db, process.cwd());
  try {
    db.exec("CREATE TABLE 値(名前 TEXT PRIMARY KEY, 中身 TEXT)");
    for (const [k, x] of Object.entries({ sel, version, name })) db.prepare("INSERT INTO 値 VALUES(?, ?)").run(k, JSON.stringify(x));
    db.exec(スキル.readSql(path.join(__dirname, "..", "..", "..", "共通", "scripts", "決まり/まとめ.sql/承認を選ぶ.sql")));
    return JSON.parse(db.prepare("SELECT 値 FROM 出力 WHERE 名前 = 'chosen'").get().値);
  } finally { db.close(); }
}

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "sarif-findings-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));

test("findTarget は、回の数が最も大きいフォルダの 調べ直しの結果.json を使い(10 は 9 より大きい)、なければ 指摘の一覧.json にする", () => {
  const d = fs.mkdtempSync(path.join(tmp, "t-"));
  assert.equal(findTarget(d), path.join(d, "指摘の一覧.json"));
  for (const n of [2, 10, 9]) { fs.mkdirSync(path.join(d, `調べ直し-${n}`)); }
  assert.equal(findTarget(d), path.join(d, "指摘の一覧.json"), "最も大きい回に 調べ直しの結果.json がないとき");
  fs.writeFileSync(path.join(d, "調べ直し-10", "調べ直しの結果.json"), "{}");
  assert.equal(findTarget(d), path.join(d, "調べ直し-10", "調べ直しの結果.json"));
  assert.equal(findTarget(path.join(tmp, "ない")), path.join(tmp, "ない", "指摘の一覧.json"));
});

test("listVersion は、バイトの sha256 の 16 進 64 桁を出す", () => {
  assert.equal(listVersion(Buffer.from("[]")), "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945");
});

test("today は、YYYY-MM-DD の形で出す", () => {
  // 日付が、YYYY-MM-DD の形であることを見る
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test("readSarif は、読めない JSON と、ないファイルで null を返す", () => {
  const f = path.join(tmp, "bad.json");
  fs.writeFileSync(f, "{");
  assert.equal(readSarif(f), null);
  assert.equal(readSarif(path.join(tmp, "none.json")), null);
});

test("toFindings は、場所のある結果から、旧欄(file、line、line_end、quote、規則の観点、fix_before、指紋)を作る", () => {
  const s = toSarif([legacyItem(3, "できれば直す", { line: 2, line_end: 3, quote: "a\n  b", fix_before: "a" })]);
  const [f] = toFindings(s);
  assert.equal(f.number, 3);
  assert.equal(f.weight, "できれば直す");
  assert.equal(f.file, "src/a.css");
  assert.equal(f.line, 2);
  assert.equal(f.line_end, 3);
  assert.equal(f.quote, "a\n  b");
  assert.equal(f.rule_id, "Colors-01");
  assert.equal(f.rule_viewpoint, "Colors-01: 本文の文字と背景の色の比は 4.5:1 以上とする");
  assert.equal(f.rule_line, 34);
  assert.equal(f.fix_before, "a");
  assert.equal(f.kind, "replace");
  // 指紋が、決めた前置きと 16 進 32 桁であることを見る
  assert.match(f.fingerprint, /^fileQuote\/v1:[0-9a-f]{32}$/);
  assert.equal(f.status, "");
  assert.equal(f.decision_needed, false);
});

test("toFindings は、場所のない画面の指摘を、file と quote を空にし、画面の欄(url、width、selector、photo_area、file_guessed)を持たせる。fix_before がない指摘は空の文字列にする", () => {
  const s = toSarif([legacyItem(1, "直す", { file: "", line: 0, quote: "", fix_before: "", url: "http://localhost:3000/", width: [375], selector: ".card", photo_area: "右下", file_guessed: true })]);
  const [f] = toFindings(s);
  assert.equal(f.file, "");
  assert.equal(f.quote, "");
  assert.equal(f.line, 0);
  assert.equal(f.fix_before, "");
  assert.deepEqual([f.url, f.width, f.selector, f.photo_area, f.file_guessed], ["http://localhost:3000/", [375], ".card", "右下", true]);
});

test("toFindings は、行が決まらない推し量ったファイルの指摘の line を 0 にし、related_rules を規則の欄つきの配列にし、状態を status に出す", () => {
  const s = toSarif([legacyItem(1, "直す", { line: 0, status: "直さないと決めた箇所への、別の決まりの指摘" }), legacyItem(2, "直す", { status: "なくなった" }), legacyItem(3, "直す", { status: "直さないと決めた" }), legacyItem(4, "直す", { rule_id: "Components-02" })]);
  s.runs[0].results[3].properties.related_rules = ["Colors-01"];
  const fs4 = toFindings(s);
  assert.equal(fs4[0].line, 0);
  assert.deepEqual(fs4.slice(0, 3).map((x) => x.status), ["直さないと決めた箇所への、別の決まりの指摘", "なくなった", "直さないと決めた"]);
  assert.equal(fs4[3].related_rules[0].rule_id, "Colors-01");
  assert.equal(fs4[3].related_rules[0].rule_viewpoint, "Colors-01: 本文の文字と背景の色の比は 4.5:1 以上とする");
});

test("toFindings は、直したあとの見た目と変更の組の 2 件目からの変更と、照合する人で分かれた指摘を旧欄に写す", () => {
  const ch = { file: "style.css", before: "x", occurrence: 1, after: "" };
  const [a, b] = toFindings(toSarif([legacyItem(1, "直す", { fix_after: "", after_look: "見出しの文字は中央寄せのまま", other_changes: [[ch]], split: true }), legacyItem(2, "直す")]));
  assert.equal(a.fix_after, "");
  assert.equal(a.after_look, "見出しの文字は中央寄せのまま");
  assert.deepEqual(a.other_changes, [[ch]]);
  assert.equal(a.split, true);
  assert.deepEqual([b.after_look, b.other_changes, b.split], ["", [], false]);
});

test("toFindings の指紋は、作り方ごとの 3 つの名前のどれでも読む", () => {
  for (const name of ["fileQuote/v1", "screenPlace/v1", "fileLine/v1"]) {
    const sarif = toSarif([legacyItem(1, "直す")]);
    const print = `${name}:${"a".repeat(32)}`;
    sarif.runs[0].results[0].partialFingerprints = { [name]: print };
    assert.equal(toFindings(sarif)[0].fingerprint, print);
    assert.equal(fingerprintIn(sarif.runs[0].results[0]), print);
    assert.equal(fingerprintHash(print), "a".repeat(32));
  }
});

test("identityLinks は、識別コードと規則が同じ指摘が 2 件あるとき、番号がその中にある件だけを合うとする", () => {
  const sarif = toSarif([legacyItem(1, "直す"), legacyItem(2, "直す"), legacyItem(3, "直す", { rule_id: "Layout-01" })]);
  const ids = identitiesOf(sarif);
  const at = path.join(tmp, "識別.json");
  fs.writeFileSync(at, JSON.stringify(sarif));
  assert.deepEqual(identityLinks({ fix: ids }, at).lines, []);
  assert.deepEqual(identityLinks({ fix: [{ ...ids[0], number: 3 }] }, at).lines, ["/fix/0: 番号 3 の識別コードと規則が、一覧の指摘 3 と合わない(識別コードと規則が同じ指摘: 1、2)。直し方: 番号を選び直す"]);
});

test("chooseApproval は、選んだものと指紋と規則を持ち、一覧の版が合う最後の承認を返し、ないときは使わない理由を返す", () => {
  const v = "a".repeat(64);
  const ap = (n, over = {}) => ({ 一覧: "指摘の一覧.json", 一覧の版: v, 選んだもの: "x", fix: [{ number: n, fingerprint: "f", ruleId: "r" }], skip: [], ...over });
  const old = ap(9, { fix: [{ number: 9 }] });
  const html = ap(8, { 選んだもの: undefined });
  const go = (...list) => chooseApproval({ 承認: list }, v, "指摘の一覧.json");
  assert.equal(go(ap(1), ap(2), old, html).approval.fix[0].number, 2);
  assert.ok(go(old).why.includes("識別コードと規則の番号を持たない"));
  assert.ok(go(html).why.includes("欄「選んだもの」がない"));
  assert.ok(go(ap(1, { 一覧の版: "b".repeat(64) })).why.includes("一覧の名前か一覧の版"));
  assert.equal(chooseApproval(null, v, "指摘の一覧.json").approval, null);
});
