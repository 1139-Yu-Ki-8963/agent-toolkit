#!/usr/bin/env node
// 目的: DESIGN.md の部品の規則(「<タグ> の部品 <G番号> …」の文)の対象の要素の集まりを決め、画面のファイルから、その集まりに当たる要素(ファイル、開始行、終了行、タグ、クラス)を出す。文の形は 3 つ読む。「<タグ> の部品 <G番号> のうち、クラス `<c1>`、`<c2>` をすべて持つ要素は、`<作り>`(基本)、`<作り>`(変種) のどれかの作りにする」(対象は、そのタグでクラスをすべて持つ要素)。「<タグ> の部品 <G番号> は、対象を `<作り>`、`<作り>` に当たる要素だけとし、そのどれかの作りにする」(対象は、並べた作り(タグとクラス)のどれかに当たる要素)。既存の形「<タグ> の部品は、…のどれかの作りにしなければならない」「…使う作りがない」(対象は、そのタグの要素のすべて)。どの形でも、対象でない要素(例: クラスのない th)は、対象に入れない
// 引数: --rules "<DESIGN.mdの規則の一覧.json>" --out "<書く JSON のパス>" "<画面のファイルのパス>"...
// 読むもの: <DESIGN.mdの規則の一覧.json>(rules の id、text)、画面のファイル
// 書くもの: <書く JSON のパス>({"rules": [{"rule_id", "kind", "tag", "classes", "builds", "description"}], "targets": [{"rule_id", "file", "line", "line_end", "tag", "classes"}]})。標準出力の最後の行に {"規則の数", "対象の要素の数"}。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた(部品の規則が 0 件のときも 0)。2 は呼び出しの誤りか、規則の一覧を読めないか、画面のファイルを読めない
const fs = require("fs");
const path = require("path");
const stopWith = (line) => { console.log(line); console.error(`理由: ${line}。`); console.error("ユーザーが次にすること: スキルのフォルダに scripts/component-scope.js があるかと、規則の一覧と画面のファイルを読めるかを確かめてから、もう一度実行する。"); };

const esc = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 開始タグの中の、引用符の中のテンプレートのタグ(<%= … %> や <tpl:msg key="…" />)と、開始タグの中のテンプレートのタグを 1 つのまとまりとして読むための部品。引用符の中で、テンプレートのタグの引用符が読み取りを切らない。
const TPL = "<%[\\s\\S]*?%>|<[\\w:.-]+[^<>]*>";
const ATTR = `(?:"(?:${TPL}|[^"<]|<)*"|'(?:${TPL}|[^'<]|<)*'|\\{(?:[^{}]|\\{[^{}]*\\})*\\}|<%[\\s\\S]*?%>|[^<>"'{}])`;
const VOID = new Set(["input", "img", "br", "hr", "meta", "link", "area", "base", "col", "embed", "source", "track", "wbr"]);

// 作りの 1 つ(逆引用符の中の文字)を、タグとクラスにする。「th.cell.head」「<th class="cell head">」「th class="cell head"」「.cell」(タグなし)を読む。
function parseBuild(raw, defaultTag) {
  const s = String(raw).trim().replace(/^<|\/?>$/g, "");
  const cls = s.match(/\bclass(?:Name)?\s*=\s*["']([^"']*)["']/);
  if (cls) {
    const tag = s.match(/^([A-Za-z][\w:.-]*)/);
    return { tag: tag ? tag[1] : defaultTag, classes: cls[1].split(/\s+/).filter(Boolean) };
  }
  const parts = s.split(".");
  const head = parts[0].trim();
  return { tag: head === "" ? defaultTag : head, classes: parts.slice(1).map((c) => c.trim()).filter(Boolean) };
}

const ticks = (text) => [...String(text).matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const TAG = "`?([A-Za-z][\\w:.-]*)`?";

// 部品の規則の文から、対象の決め方を読む。部品の規則でない文は null。
function parseScope(text) {
  const t = String(text ?? "").trim();
  // 共通のクラスで決める形
  let m = t.match(new RegExp(`^${TAG}\\s*の部品\\s*(\\S+?)\\s*のうち、\\s*クラス\\s*(.+?)\\s*をすべて持つ要素は`));
  if (m) {
    const classes = ticks(m[3]).map((c) => c.replace(/^\./, "").trim()).filter(Boolean);
    if (classes.length > 0) return { kind: "classes", tag: m[1], group: m[2], classes, description: `${m[1]} で、クラス ${classes.join("、")} をすべて持つ要素` };
  }
  // 作りを並べて決める形
  m = t.match(new RegExp(`^${TAG}\\s*の部品\\s*(\\S+?)\\s*は、\\s*対象を\\s*(.+?)\\s*に当たる要素だけとし`));
  if (m) {
    const builds = ticks(m[3]).map((b) => parseBuild(b, m[1]));
    if (builds.length > 0) return { kind: "builds", tag: m[1], group: m[2], builds, description: `${builds.map((b) => b.tag + b.classes.map((c) => `.${c}`).join("")).join("、")} に当たる要素` };
  }
  // 既存の形は、タグの全体にかかる
  m = t.match(new RegExp(`^${TAG}\\s*の部品(?:\\s*\\S+?)?\\s*(?:は|のうち)、.*(?:のどれかの作りにしなければならない|のどれかにしなければならない|使う作りがない)`));
  if (m) return { kind: "tag", tag: m[1], group: "", description: `${m[1]} の要素のすべて` };
  return null;
}

const lineAt = (text, index) => text.slice(0, index).split("\n").length;

// 画面のファイルの文字列から、タグの要素を出す(開始行、終了行、クラス)。コメントは、行の番号を保つため、改行だけを残して空にする。
function elementsOf(source, tag) {
  const text = source.replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ""));
  const out = [];
  const open = new RegExp(`<${esc(tag)}(?![\\w:.-])(${ATTR}*?)(/?)>`, "gi");
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const attrs = m[1];
    const cm = attrs.match(/(?<![\w-])class(?:Name)?\s*=\s*(?:"((?:<%[\s\S]*?%>|[^"])*)"|'((?:<%[\s\S]*?%>|[^'])*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})/);
    const value = cm ? (cm[1] ?? cm[2] ?? cm[3] ?? "") : "";
    // テンプレートのタグの文字は、クラスの名前として数えない。
    const classes = value.replace(/<%[\s\S]*?%>|<[\w:.-]+[^<>]*>/g, " ").split(/\s+/).filter(Boolean);
    const start = m.index;
    let end = open.lastIndex;
    if (!m[2] && !VOID.has(tag.toLowerCase())) {
      const close = new RegExp(`<(/?)${esc(tag)}(?![\\w:.-])${ATTR}*?(/?)>`, "gi");
      close.lastIndex = start;
      let depth = 0;
      for (let c = close.exec(text); c; c = close.exec(text)) {
        if (c[1]) depth--; else if (!c[2]) depth++;
        if (depth <= 0) { end = close.lastIndex; break; }
      }
    }
    out.push({ tag, classes, line: lineAt(text, start), line_end: lineAt(text, Math.max(start, end - 1)) });
  }
  return out;
}

// 規則の対象の要素の集まりに、要素が入るか。
function inScope(scope, el) {
  const has = (cs) => cs.every((c) => el.classes.includes(c));
  if (scope.kind === "tag") return el.tag.toLowerCase() === scope.tag.toLowerCase();
  if (scope.kind === "classes") return el.tag.toLowerCase() === scope.tag.toLowerCase() && has(scope.classes);
  return scope.builds.some((b) => el.tag.toLowerCase() === b.tag.toLowerCase() && has(b.classes));
}

const STYLE = /\.(?:css|scss|less)$/i;

// 規則の一覧の部品の規則ごとに対象の決め方を読み、画面のファイルの要素のうち対象に入るものを出す。
function scopeTargets(rules, files) {
  const scopes = [];
  for (const r of rules) {
    const s = String(r.id).startsWith("Components-") ? parseScope(r.text) : null;
    if (s) scopes.push({ rule_id: r.id, ...s });
  }
  const targets = [];
  // 部品の規則がないときは、画面のファイルを読まない。
  const screens = scopes.length === 0 ? [] : [...new Set(files)].filter((f) => !STYLE.test(f));
  for (const file of screens) {
    const source = fs.readFileSync(file, "utf8");
    for (const s of scopes) {
      const tags = s.kind === "builds" ? [...new Set(s.builds.map((b) => b.tag))] : [s.tag];
      for (const tag of tags) {
        for (const el of elementsOf(source, tag)) {
          if (inScope(s, el)) targets.push({ rule_id: s.rule_id, file, line: el.line, line_end: el.line_end, tag: el.tag, classes: el.classes });
        }
      }
    }
  }
  targets.sort((a, b) => (a.rule_id < b.rule_id ? -1 : a.rule_id > b.rule_id ? 1 : 0) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) || a.line - b.line);
  return { rules: scopes.map(({ rule_id, kind, tag, classes, builds, description }) => ({ rule_id, kind, tag, ...(classes ? { classes } : {}), ...(builds ? { builds } : {}), description })), targets };
}

function parseArgs(argv) {
  const a = { rules: null, out: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--rules") a.rules = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else a.files.push(argv[i]);
  }
  if (!a.rules || !a.out) throw new Error("--rules と --out が要る");
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const data = JSON.parse(fs.readFileSync(a.rules, "utf8"));
    if (!data || !Array.isArray(data.rules)) throw new Error(`${a.rules} が rules の配列を持たない`);
    const result = scopeTargets(data.rules, a.files);
    fs.writeFileSync(a.out, JSON.stringify(result, null, 2) + "\n");
    console.log(JSON.stringify({ 規則の数: result.rules.length, 対象の要素の数: result.targets.length }));
  } catch (e) {
    stopWith(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { parseScope, parseBuild, elementsOf, inScope, scopeTargets, STYLE };
