#!/usr/bin/env node
// 目的: DESIGN.md の部品の規則(「<タグ> の部品 <G番号> …」の文)の対象の要素の集まりを決め、画面のファイルから、その集まりに当たる要素(ファイル、開始行、終了行、タグ、クラス)を出す。文の形は 3 つ読む。「<タグ> の部品 <G番号> のうち、クラス `<c1>`、`<c2>` をすべて持つ要素は、`<作り>`(基本)、`<作り>`(変種) のどれかの作りにする」(対象は、そのタグでクラスをすべて持つ要素)。「<タグ> の部品 <G番号> は、対象を `<作り>`、`<作り>` に当たる要素だけとし、そのどれかの作りにする」(対象は、並べた作り(タグとクラス)のどれかに当たる要素)。既存の形「<タグ> の部品は、…のどれかの作りにしなければならない」「…使う作りがない」(対象は、そのタグの要素のすべて)。どの形でも、対象でない要素(例: クラスのない th)は、対象に入れない。テンプレートの区切りと、クラスを書く属性の名前の形と、見た目のファイルの拡張子は、共通の設定の JSON(assets/画面のファイルの書き方.json)の値で見分ける
// 引数: --rules "<DESIGN.mdの規則の一覧.json>" --out "<書く JSON のパス>" "<画面のファイルのパス>"...
// 読むもの: スキルのフォルダの assets/画面のファイルの書き方.json(list-ui-files.js を通して読む)、<DESIGN.mdの規則の一覧.json>(rules の id、text)、画面のファイル、references/ の形のファイル(DESIGN.mdの規則の一覧.schema.json、部品の規則の対象.schema.json)
// 書くもの: <書く JSON のパス>({"rules": [{"rule_id", "kind", "tag", "classes", "builds", "description"}], "targets": [{"rule_id", "file", "line", "line_end", "tag", "classes"}]})。標準出力の最後の行に {"規則の数", "対象の要素の数"}。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた(部品の規則が 0 件のときも 0)。2 は呼び出しの誤りか、規則の一覧を読めないか形に合わないか、画面のファイルを読めない
const fs = require("fs");
const path = require("path");
const { StopError, readShaped, writeShaped, reportStopOnBoth } = require("./json-files.mjs");
const { STYLE_FILE, TEMPLATE_SPAN, isClassAttr } = require("./list-ui-files.js");

// 文字の並びを、正規表現の記号でなく文字として探すため、記号の前に逆スラッシュを追加する。
const esc = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 開始タグの中の、引用符の中のテンプレートのタグ(テンプレートの区切りで囲んだ式や <tpl:msg key="…" />)と、開始タグの中のテンプレートのタグを 1 つのまとまりとして読むための部品。テンプレートの区切りは、設定の JSON の「テンプレートの区切り」のすべて(<% %>、<? ?>、{{ }} など)とする。引用符の中で、テンプレートのタグの引用符が読み取りを切らない。
const TPL = `${TEMPLATE_SPAN}|<[\\w:.-]+[^<>]*>`;
const ATTR = `(?:"(?:${TPL}|[^"<]|<)*"|'(?:${TPL}|[^'<]|<)*'|${TEMPLATE_SPAN}|\\{(?:[^{}]|\\{[^{}]*\\})*\\}|[^<>"'{}])`;
// 開始タグの属性の名前と値の組。値のない「class:名前」の形も、属性として読む。
const ATTR_PAIR = new RegExp(`([^\\s=<>"'/{}]+)\\s*=\\s*("(?:${TPL}|[^"<]|<)*"|'(?:${TPL}|[^'<]|<)*'|${TEMPLATE_SPAN}|\\{(?:[^{}]|\\{[^{}]*\\})*\\}|[^\\s<>"'{}]+)|(?<![\\w:-])(class:[\\w-]+)`, "g");
// クラスを組み立てる式から、クラスの名前の文字列だけを取り出す。式の埋め込み(${…})は、名前が決まらないので空白にする。
const literals = (text) => [...String(text).matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)].map((m) => (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, " "));

// 開始タグの属性から、要素が持つクラスの名前を読む。クラスを書く属性は、class、className と、設定の JSON の「クラスを組み立てる属性の名前の形」に合う属性とする。
// - class と className の引用符の値: テンプレートのタグを除いた語。波括弧の値: 中の文字列の語。
// - ほかのクラスを組み立てる属性(:class、x-bind:class、th:class など): 値の中の文字列の語と、値がオブジェクト({ 名前: 式 })のときのキーの名前。
// - 属性の名前の中のクラス(class:名前、[class.名前]): その名前。
// モジュールの参照(styles.x、$style.x)は、作る時に名前が変わるので、クラスの名前に入れない。
function classesOf(attrs) {
  const out = [];
  for (const a of attrs.matchAll(ATTR_PAIR)) {
    const name = a[1] ?? a[3];
    if (!isClassAttr(name)) continue;
    // 「class:名前」と「[class.名前]」は、属性の名前がクラスを持つので、名前からクラスを読む。
    const inName = name.match(/class[.:]([\w-]+)\]?$/i);
    if (inName) { out.push(inName[1]); continue; }
    const raw = a[2] ?? "";
    // 属性の値の中身だけを読むため、前後の引用符を除く。
    const quoted = /^["']/.test(raw) ? raw.slice(1, -1) : raw;
    let words;
    // テンプレートの区切りの中の語を、クラスの名前としないため、空白にする。
    if (/^(class|className)$/.test(name) && raw[0] !== "{") words = quoted.replace(new RegExp(TPL, "g"), " ");
    // { で始まる値は式なので、式の中の文字列だけをクラスの名前とする。
    else if (raw[0] === "{" || /^(class|className)$/.test(name)) words = literals(quoted).join(" ");
    // { 名前: 条件 } の書き方は、クラスの名前が文字列でなくキーにあるので、文字列だけを読むと落ちる。キーも読む
    else words = [...literals(quoted), ...(/^\s*\{/.test(quoted) ? [...quoted.matchAll(/(?:^|[{,])\s*([\w-]+)\s*:/g)].map((m) => m[1]) : [])].join(" ");
    // クラスの値は、空白で区切った名前の並びなので、名前ごとに分ける。
    out.push(...words.split(/\s+/).filter(Boolean));
  }
  return [...new Set(out)];
}
const VOID = new Set(["input", "img", "br", "hr", "meta", "link", "area", "base", "col", "embed", "source", "track", "wbr"]);

// 作りの 1 つ(逆引用符の中の文字)を、タグとクラスにする。「th.cell.head」「<th class="cell head">」「th class="cell head"」「.cell」(タグなし)を読む。
function parseBuild(raw, defaultTag) {
  // 作りを「<th.cell>」のように書いた規則も読めるように、前後の山括弧を除く。
  const s = String(raw).trim().replace(/^<|\/?>$/g, "");
  // 作りの属性の書き方も、画面のファイルと同じに、クラスを書く属性(class、className と、設定の JSON の「クラスを組み立てる属性の名前の形」)で読む。
  const cls = /=|(?:^|\s)class:/.test(s) ? classesOf(s.replace(/^[A-Za-z][\w:.-]*/, "")) : null;
  if (cls && cls.length > 0) {
    // 「th.cell」の th のように、タグでも対象を絞る作りがあるため、頭の名前をクラスと分けて読む
    const tag = s.match(/^([A-Za-z][\w:.-]*)/);
    return { tag: tag ? tag[1] : defaultTag, classes: cls };
  }
  const parts = s.split(".");
  const head = parts[0].trim();
  return { tag: head === "" ? defaultTag : head, classes: parts.slice(1).map((c) => c.trim()).filter(Boolean) };
}

// 規則の文は、クラスと作りを逆引用符で囲むので、その中身を取り出す。
const ticks = (text) => [...String(text).matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const TAG = "`?([A-Za-z][\\w:.-]*)`?";

// 部品の規則の文から、対象の決め方を読む。部品の規則でない文は null。
function parseScope(text) {
  const t = String(text ?? "").trim();
  // DESIGN.md の形の決まりが、対象の決め方の文を 3 つの決まった文に限るため、文の全体で見分ける。1 つ目は、共通のクラスで決める文
  let m = t.match(new RegExp(`^${TAG}\\s*の部品\\s*(\\S+?)\\s*のうち、\\s*クラス\\s*(.+?)\\s*をすべて持つ要素は`));
  if (m) {
    // 「.cell」と「cell」を同じクラスとするため、頭の点を除く。
    const classes = ticks(m[3]).map((c) => c.replace(/^\./, "").trim()).filter(Boolean);
    if (classes.length > 0) return { kind: "classes", tag: m[1], group: m[2], classes, description: `${m[1]} で、クラス ${classes.join("、")} をすべて持つ要素` };
  }
  // 2 つ目は、作りを並べて決める文。クラスの文と同じ書き出しなので、「対象を」のあとで見分ける
  m = t.match(new RegExp(`^${TAG}\\s*の部品\\s*(\\S+?)\\s*は、\\s*対象を\\s*(.+?)\\s*に当たる要素だけとし`));
  if (m) {
    const builds = ticks(m[3]).map((b) => parseBuild(b, m[1]));
    if (builds.length > 0) return { kind: "builds", tag: m[1], group: m[2], builds, description: `${builds.map((b) => b.tag + b.classes.map((c) => `.${c}`).join("")).join("、")} に当たる要素` };
  }
  // 3 つ目は、前の版の DESIGN.md の文。対象を絞る語を持たないので、タグの全体を対象にする
  m = t.match(new RegExp(`^${TAG}\\s*の部品(?:\\s*\\S+?)?\\s*(?:は|のうち)、.*(?:のどれかの作りにしなければならない|のどれかにしなければならない|使う作りがない)`));
  if (m) return { kind: "tag", tag: m[1], group: "", description: `${m[1]} の要素のすべて` };
  return null;
}

const lineAt = (text, index) => text.slice(0, index).split("\n").length;

// 画面のファイルの文字列から、タグの要素を出す(開始行、終了行、クラス)。コメントは、行の番号を保つため、改行だけを残して空にする。
function elementsOf(source, tag) {
  // コメントの中のタグを要素としないため、行の番号が変わらないように、改行だけを残して消す。
  const text = source.replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ""));
  const out = [];
  // 「<th」で始まる「<thead」のような別のタグに当てないため、名前の直後が名前の文字でないことを見る。
  const open = new RegExp(`<${esc(tag)}(?![\\w:.-])(${ATTR}*?)(/?)>`, "gi");
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const attrs = m[1];
    // テンプレートのタグの文字は、クラスの名前として数えない。
    const classes = classesOf(attrs);
    const start = m.index;
    let end = open.lastIndex;
    if (!m[2] && !VOID.has(tag.toLowerCase())) {
      // 入れ子の同じタグを数えて、対になる閉じタグを見つけるため、開きタグと閉じタグの両方に当てる。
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

// 見た目のファイル(設定の JSON の「スタイル」の拡張子のファイル)は、要素を持たないので読まない。
const STYLE = STYLE_FILE;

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
    let source;
    try { source = fs.readFileSync(file, "utf8"); } catch (e) { throw new StopError(2, `画面のファイル ${file} を読めない(${e.code ?? e.message})`, "画面のファイルのパスと権限を確かめてから、もう一度実行する。"); }
    for (const s of scopes) {
      const tags = s.kind === "builds" ? [...new Set(s.builds.map((b) => b.tag))] : [s.tag];
      for (const tag of tags) {
        for (const el of elementsOf(source, tag)) {
          if (inScope(s, el)) targets.push({ rule_id: s.rule_id, file, line: el.line, line_end: el.line_end, tag: el.tag, classes: el.classes });
        }
      }
    }
  }
  // 同じ入力から同じ中身を書くため、規則、ファイル、行の順に並べる。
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
  if (!a.rules || !a.out) throw new StopError(2, "呼び出しの誤り: --rules と --out が要る", 'node "<SKILL.md があるフォルダ>/scripts/component-scope.js" --rules "<DESIGN.mdの規則の一覧.json>" --out "<書く JSON のパス>" "<画面のファイルのパス>"... の形で、もう一度実行する。');
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const data = readShaped(a.rules, "DESIGN.mdの規則の一覧", "step 4-2 の read-design-md.mjs");
    const result = scopeTargets(data.rules, a.files);
    writeShaped(a.out, "部品の規則の対象", result, "component-scope.js");
    console.log(JSON.stringify({ 規則の数: result.rules.length, 対象の要素の数: result.targets.length }));
  } catch (e) {
    process.exitCode = reportStopOnBoth(e, "component-scope.js");
  }
}

if (require.main === module) main();
module.exports = { parseScope, parseBuild, elementsOf, inScope, scopeTargets, STYLE };
