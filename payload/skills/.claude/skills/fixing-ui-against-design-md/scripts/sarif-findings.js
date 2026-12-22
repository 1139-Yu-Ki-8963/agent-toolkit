#!/usr/bin/env node
// 目的: SARIF 2.1.0 の指摘の一覧(指摘の一覧.json か調べ直しの結果.json)から、直す対象の一覧を決め、指摘 1 件ごとの旧欄(number、weight、file、line、quote など)を作り直し、直す指摘の選択の承認 1 件を決める部品(ほかのスクリプトが読む)
// 引数: なし(require で読む。findTarget(folder)、listVersion(buf)、readSarif(path)、toFindings(sarif)、pickApproval(sel, version, name)、today() を出す)
// 読むもの: なし(findTarget は指摘の一覧のフォルダの直下のフォルダの名前を読む)
// 書くもの: なし
// 終了コード: 0(直接実行したときは、何もせずに終わる)
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

// 回の数は、名前「調べ直し-<回>」の数で比べる(文字の順では 調べ直し-10 が 調べ直し-9 より前になるため)。回の数が最も大きいフォルダに 調べ直しの結果.json があればそのパス、なければ 指摘の一覧.json のパスを返す
function findTarget(folder) {
  let entries = [];
  try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { entries = []; }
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
    fingerprint: res.partialFingerprints ? res.partialFingerprints["fileQuote/v1"] : "",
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

module.exports = { findTarget, listVersion, readSarif, toFindings, pickApproval, today };
