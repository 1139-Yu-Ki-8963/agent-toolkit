#!/usr/bin/env node
// 目的: SARIF 2.1.0 の指摘の一覧(指摘の一覧.json か調べ直しの結果.json)から、直す対象の一覧を決め、指摘 1 件ごとの旧欄(number、weight、file、line、quote など)を作り直し、直す指摘の選択の承認 1 件と使えない理由を決め、番号と指紋と規則を持つ件が一覧の同じ 1 件の指摘を指すかを確かめる部品(ほかのスクリプトが読む)。指紋は、作り方ごとの名前(fileQuote/v1、screenPlace/v1、fileLine/v1)のどれか 1 つを持つ。同じ指紋と規則の指摘が一覧に 2 件以上あるときは、番号がその中の 1 件と同じときだけ、その指摘とする
// 引数: なし(require で読む。findTarget(folder)、listVersion(buf)、readSarif(path)、toFindings(sarif)、pickApproval(sel, version, name)、chooseApproval(sel, version, name)、fingerprintIn(結果 1 件)、fingerprintHash(指紋)、identitiesOf(sarif)、identityProblems(件の配列, 識別の配列, 欄の場所)、today() を出す)
// 読むもの: 引数の指摘の一覧(readSarif)と、指摘の一覧のフォルダの直下のフォルダの名前(findTarget)
// 書くもの: なし
// 終了コード: 0(直接実行したときは、何もせずに終わる)
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

// 回の数は、名前「調べ直し-<回>」の数で比べる(文字の順では 調べ直し-10 が 調べ直し-9 より前になるため)。回の数が最も大きいフォルダに 調べ直しの結果.json があればそのパス、なければ 指摘の一覧.json のパスを返す
function findTarget(folder) {
  let entries = [];
  try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { entries = []; }
  // 名前から回の数を取り出し、大きい順に並べて、先頭を最も新しい回にする
  const rounds = entries.filter((e) => e.isDirectory()).map((e) => /^調べ直し-(\d+)$/.exec(e.name)).filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]));
  const latest = rounds.length ? path.join(folder, rounds[0][0], "調べ直しの結果.json") : null;
  return latest && fs.existsSync(latest) ? latest : path.join(folder, "指摘の一覧.json");
}

// 一覧の JSON のバイトから、一覧の版(sha256 の 16 進 64 桁)を出す
const listVersion = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

// 今日の日付を、ローカルの日付の YYYY-MM-DD で返す
function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// SARIF の JSON を読む。読めないときは null
function readSarif(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

// 指紋の名前は、作り方で分かれる(ファイルと引用、URL と写真の中の場所かセレクタ、ファイルと行)。checking-ui-against-design-md の list-sarif.mjs と同じ並びにする
const FINGERPRINT_NAMES = ["fileQuote/v1", "screenPlace/v1", "fileLine/v1"];

// 指紋の、名前のあとの 32 桁。前の版の一覧と記録は、どの作り方の指紋も fileQuote/v1 の名前で持つので、前の記録と比べるときは、この部分だけを比べる
const fingerprintHash = (fp) => String(fp).slice(String(fp).lastIndexOf(":") + 1);

// SARIF の結果 1 件の指紋
const fingerprintIn = (res) => FINGERPRINT_NAMES.map((n) => (res.partialFingerprints || {})[n]).find((v) => v !== undefined);

// 一覧の指摘ごとの、番号と指紋と規則。承認と直した行が、別のファイルの指摘を指すときの識別に使う
const identitiesOf = (sarif) => sarif.runs[0].results.map((r) => ({ number: r.properties.number, fingerprint: fingerprintIn(r), ruleId: r.ruleId }));

// 番号と指紋と規則を持つ件のうち、一覧の同じ 1 件を指さない件の、外れの行を返す。同じ指紋と規則の指摘が 2 件以上あるときも、その中に番号が同じ指摘がなければ、別の指摘を指さないように、外れとする
function identityProblems(items, identities, at) {
  return items.flatMap((x, i) => {
    const same = identities.filter((e) => e.fingerprint === x.fingerprint && e.ruleId === x.ruleId);
    if (same.some((e) => e.number === x.number)) return [];
    return [`${at}/${i}: 番号 ${x.number} の指紋と規則が、一覧の指摘 ${x.number} と合わない(同じ指紋と規則の指摘: ${same.map((e) => e.number).join("、") || "なし"})。直し方: 番号を選び直す`];
  });
}

// SARIF の結果 1 件から、旧欄の指摘 1 件を作る。規則の文と行は、結果ではなく tool.driver.rules にあるので、規則の表から引く
function toFinding(res, rules) {
  const p = res.properties || {};
  const loc = Array.isArray(res.locations) && res.locations[0] ? res.locations[0].physicalLocation : null;
  const region = loc && loc.region ? loc.region : {};
  const rule = rules.get(res.ruleId) || { text: "", line: 0, weight: "" };
  const f = {
    number: p.number,
    weight: p["重さ"],
    file: loc ? loc.artifactLocation.uri : "",
    line: Number.isInteger(region.startLine) ? region.startLine : 0,
    line_end: Number.isInteger(region.endLine) ? region.endLine : (Number.isInteger(region.startLine) ? region.startLine : 0),
    quote: region.snippet ? region.snippet.text : "",
    occurrence: p.occurrence,
    rule_id: res.ruleId,
    rule_viewpoint: `${res.ruleId}: ${rule.text}`,
    rule_quote: rule.text,
    rule_line: rule.line,
    problem: res.message.text,
    fix_before: typeof p.fix_before === "string" ? p.fix_before : "",
    fix_after: p.fix_after,
    fix_reason: p.fix_reason,
    decision_needed: p.decision_needed === true,
    kind: p.kind,
    // 変更の組の 2 件目からの変更(案ごとの配列の配列)と、案ごとの直したあとの見た目。ないときは、案の数だけ空の配列と、空の文字列の並びにする。
    other_changes: Array.isArray(p.other_changes) ? p.other_changes : [],
    after_look: p.after_look === undefined ? "" : p.after_look,
    split: p["照合する人で分かれた"] ? true : false,
    insert_after: typeof p.insert_after === "string" ? p.insert_after : "",
    fingerprint: fingerprintIn(res) || "",
    status: "",
    needs_value: p["値が要る"] || null,
    limit_basis: Array.isArray(p["上限の根拠"]) ? p["上限の根拠"] : [],
  };
  if (Array.isArray(p.related_rules)) {
    f.related_rules = p.related_rules.map((id) => {
      const r = rules.get(id) || { text: "", line: 0, weight: "" };
      return { rule_id: id, rule_line: r.line, rule_viewpoint: `${id}: ${r.text}`, rule_quote: r.text, weight: r.weight };
    });
  }
  const s = p["画面"];
  if (s) {
    f.url = s.url; f.width = s.width; f.file_guessed = s.file_guessed === true;
    if (s.selector) f.selector = s.selector;
    if (s.photo_area) f.photo_area = s.photo_area;
  }
  // 直さないと決めた箇所への別の決まりの指摘と、前の回の写しのなくなった指摘は、選べない。直さないと決めた指摘は、番号を書けば選べるが、「全部」には入れない
  if (p["直さない記録との照合"] === "別の決まりの指摘") f.status = "直さないと決めた箇所への、別の決まりの指摘";
  else if (p["前の回との比較"] === "なくなった") f.status = "なくなった";
  else if (p["直さない記録との照合"] === "直さないと決めた") f.status = "直さないと決めた";
  return f;
}

// SARIF の指摘の一覧から、旧欄の指摘の配列を作る(結果の並びのまま)
function toFindings(sarif) {
  const run = sarif.runs[0];
  const rules = new Map(run.tool.driver.rules.map((r) => [r.id, { text: r.fullDescription.text, line: r.properties.rule_line, weight: r.properties["重さ"] }]));
  return run.results.map((r) => toFinding(r, rules));
}

// 直す指摘の選択のファイルの承認のうち、一覧の版と一覧の名前が今の一覧と合う最後の 1 件を返す。合う承認がないときは null
function pickApproval(sel, version, name) {
  const list = sel && Array.isArray(sel["承認"]) ? sel["承認"] : [];
  const ok = list.filter((a) => a && a["一覧の版"] === version && a["一覧"] === name);
  return ok.length ? ok[ok.length - 1] : null;
}

// 使う承認(スクリプトが書き、すべての件が指紋と規則を持ち、一覧の版と名前が合う最後の 1 件)と、ないときの使わない理由(why)を返す。前の HTML が保存した形(欄「選んだもの」がない)と、番号だけの前の形の承認は、使わない
function chooseApproval(sel, version, name) {
  const all = sel && Array.isArray(sel["承認"]) ? sel["承認"].filter(Boolean) : [];
  const written = all.filter((a) => a["選んだもの"]);
  const named = (a) => [a.fix, a.skip].every((list) => Array.isArray(list) && list.every((x) => x && x.fingerprint && x.ruleId));
  const approval = pickApproval({ 承認: written.filter(named) }, version, name);
  if (approval) return { approval, why: null };
  if (pickApproval({ 承認: written }, version, name)) return { approval: null, why: "前の形で、直す指摘と直さない指摘の、指紋と規則の番号を持たない" };
  if (pickApproval({ 承認: all }, version, name)) return { approval: null, why: "前の HTML が保存した形で、欄「選んだもの」がない" };
  return { approval: null, why: `一覧の名前か一覧の版が、今の一覧 ${name}(版 ${version.slice(0, 12)})と合わない` };
}

module.exports = { findTarget, listVersion, readSarif, toFindings, pickApproval, chooseApproval, fingerprintIn, fingerprintHash, identitiesOf, identityProblems, today };
