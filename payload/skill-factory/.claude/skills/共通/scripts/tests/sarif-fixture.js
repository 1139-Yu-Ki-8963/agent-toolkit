#!/usr/bin/env node
// 目的: テストが使う架空の SARIF 2.1.0 の指摘の一覧と、架空のプロジェクトのフォルダを作る部品(テストが読む。旧欄の指摘の配列から、形のファイルに合う SARIF を作る)
// 引数: なし(require で読む。toSarif(旧欄の指摘の配列, 設定)、makeProject(親のフォルダ)、legacyItem(番号, 重さ, 追加の欄) を出す)
// 読むもの: なし
// 書くもの: makeProject が、引数の親のフォルダの下にプロジェクトのフォルダ(DESIGN.md と src/a.css)を書く(親のフォルダは、呼び出すテストが作り、消す)
// 終了コード: 0(直接実行したときは、何もせずに終わる)
const fs = require("fs");
const path = require("path");

// 指紋は、共通の fingerprint.mjs と同じ作り方(ファイルと空白をそろえた引用の sha256 の先頭 32 桁)にする
const crypto = require("crypto");
// 指紋がパスの区切りと空白の違いで変わらないように、共通の fingerprint.mjs と同じくそろえる
const fileQuote = (file, quote) => `fileQuote/v1:${crypto.createHash("sha256").update(`${String(file).replace(/\\/g, "/")}\n${String(quote).replace(/\s+/g, " ").trim()}`).digest("hex").slice(0, 32)}`;

// 旧欄の指摘 1 件(テストが書く短い形)
const legacyItem = (number, weight, extra) => ({ number, weight, rule_id: "Colors-01", rule_line: 34, rule_quote: "本文の文字と背景の色の比は 4.5:1 以上とする", file: "src/a.css", line: 3, quote: "color: red;", occurrence: 1, fix_before: "color: red;", fix_after: "color: #1A1A1C;", fix_reason: "colors.text に合わせる", decision_needed: false, kind: "replace", ...extra });

// 旧欄の指摘の配列から、形のファイルに合う SARIF を作る。設定は { project, design }。status は、旧欄の表示の値(直さないと決めた箇所への、別の決まりの指摘、なくなった、直さないと決めた)
function toSarif(items, cfg = {}) {
  const ids = [...new Set(items.map((e) => e.rule_id))];
  const rules = ids.map((id) => { const e = items.find((x) => x.rule_id === id); return { id, fullDescription: { text: e.rule_quote }, properties: { rule_line: e.rule_line, 重さ: "直す" } }; });
  const results = items.map((e) => {
    const hasFile = typeof e.file === "string" && e.file !== "";
    const quote = hasFile ? e.quote : `${e.url} の ${e.photo_area || e.selector}`;
    const props = { number: e.number, 重さ: e.weight, single: false, occurrence: e.occurrence, kind: e.kind || "replace", fix_after: e.fix_after, fix_reason: e.fix_reason, decision_needed: e.decision_needed === true, checked_by: ["code"], 前の回との比較: e.status === "なくなった" ? "なくなった" : "新しく出た", 直さない記録との照合: e.status === "直さないと決めた箇所への、別の決まりの指摘" ? "別の決まりの指摘" : e.status === "直さないと決めた" ? "直さないと決めた" : "なし" };
    // 直したあとの見た目と、変更の組の 2 件目からの変更(案ごとの配列の配列)と、照合する人で分かれた指摘の理由は、テストが渡したときだけ持つ
    if (e.after_look !== undefined) props.after_look = e.after_look;
    if (e.other_changes) props.other_changes = e.other_changes;
    if (e.split) props["照合する人で分かれた"] = { 当たる: "外れる。", 当たらない: "対象の外。" };
    if (Number.isInteger(e.recommended)) { props.勧める案 = e.recommended; props.勧める理由 = "合成の理由"; }
    if (typeof e.fix_before === "string" && e.fix_before !== "" && props.kind !== "insert") props.fix_before = e.fix_before;
    if (typeof e.insert_after === "string" && e.insert_after !== "") props.insert_after = e.insert_after;
    if (e.url) props["画面"] = { url: e.url, width: e.width, photo: [e.photo || "写真/1-375.png"], file_guessed: e.file_guessed === true, ...(e.selector ? { selector: e.selector } : {}), ...(e.photo_area ? { photo_area: e.photo_area } : {}) };
    const res = { ruleId: e.rule_id, level: e.weight === "直す" ? "error" : "warning", message: { text: e.problem || "問題の文" }, partialFingerprints: { "fileQuote/v1": fileQuote(hasFile ? e.file : "", quote) }, properties: props };
    if (hasFile) {
      const region = { snippet: { text: e.quote } };
      if (e.line >= 1) { region.startLine = e.line; region.endLine = e.line_end >= e.line ? e.line_end : e.line; }
      res.locations = [{ physicalLocation: { artifactLocation: { uri: e.file, uriBaseId: "%SRCROOT%" }, region } }];
    }
    return res;
  });
  const project = cfg.project || "/tmp/project";
  return {
    version: "2.1.0",
    runs: [{
      tool: { driver: { name: "checking-ui-against-design-md", rules } },
      originalUriBaseIds: { "%SRCROOT%": { uri: `file://${project}/` } },
      results,
      properties: { 回: cfg.round || 1, プロジェクトのフォルダ: project, "DESIGN.md のパス": cfg.design || "DESIGN.md", "DESIGN.md の版": "a".repeat(64), 範囲: "src", 入口のファイルか: false, 画面: [], 照合した画面のファイル: ["src/a.css"], 合格: [], 画面で確かめていない規則: [], 直し方の案を出せなかった箇所: [], "DESIGN.md の形に合わない点": [], 当たらなくなった直さない記録: [] },
    }],
  };
}

// 架空のプロジェクト(DESIGN.md と src/a.css)を、親のフォルダの下に作り、そのパスを返す
let count = 0;
function makeProject(parent) {
  const project = path.join(parent, `project-${++count}`);
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, "DESIGN.md"), "# DESIGN\n\n- Colors-01: 本文の文字と背景の色の比は 4.5:1 以上とする\n- Components-02: ボタンの角は 8px とする\n- Accessibility-03: フォーカスの表示を消さない\n- Layout-30: 余白は 8px の倍数とする\n");
  fs.mkdirSync(path.join(project, "src"));
  fs.writeFileSync(path.join(project, "src", "a.css"), [".a {", "  display: block;", "  color: red;", "}", ".b {", "  outline: none;", "}", ""].join("\n"));
  return project;
}

module.exports = { toSarif, makeProject, legacyItem, fileQuote };
