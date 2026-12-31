#!/usr/bin/env node
// 目的: step 5-5 で、画面のファイルと当てる節の組を、パスの名前の順に並べて 20 本ずつの突き合わせの束に区切り、束ごとに、束の番号、コードで確かめる規則の番号の一覧、画面で確かめる規則の番号の一覧(画面のパスが 1 件以上のときの束 1 だけ)、ファイルと当てる節の組、下調べで当たった箇所を添えた突き合わせの束の一覧を書く。ボタンの位置の規則を持つ節は、見た目のファイルと下調べで当たったファイルに追加する。DESIGN.md の部品の規則(「<タグ> の部品 <G番号> …」の文)ごとに、対象の要素の集まり(そのタグでクラスをすべて持つ要素か、並べた作りに当たる要素)を決め、画面のファイルの対象の要素を書いて、束ごとに添える。対象でない要素(例: クラスのない th)には、部品の規則を当てない
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/画面のファイルと当てる節の組.json、<一時フォルダのパス>/DESIGN.mdの規則の一覧.json(read-design-md.mjs が書く)、<一時フォルダのパス>/下調べで当たった箇所.json、<一時フォルダのパス>/確定した入力.json(画面のパスの一覧、調べる範囲)、部品の規則の対象を探す画面のファイル、references/ の形のファイル(画面のファイルと当てる節の組.schema.json、DESIGN.mdの規則の一覧.schema.json、下調べで当たった箇所.schema.json、確定した入力.schema.json、部品の規則の対象.schema.json、照合の束の一覧.schema.json)
// 書くもの: <一時フォルダのパス>/部品の規則の対象.json(component-scope.js が決めた対象の要素の集まり)、<一時フォルダのパス>/照合の束の一覧.json([{"number", "code_rules", "screen_rules", "files": [{"file", "sections"}], "hits": [{"rule_id", "file", "line", "text"}], "scoped": [{"rule_id", "description", "targets": [{"file", "line", "line_end", "tag", "classes"}]}]}]。screen_rules は番号の配列か "なし")。標準出力の最後の行に要約の JSON {"束の数", "画面のパスの数"}。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(読む 4 つの JSON のどれかの形が違う、当てる節が決まらないファイルがある、画面のファイルが 0 件)。2 は呼び出しの誤りか、読むファイルを読めないか、書けないか、思わぬ誤りで止まった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { StopError, readShaped, reportStop, writeShaped } from './json-files.mjs';
import search from './search-violation-examples.js';
import uiFiles from './list-ui-files.js';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { 正規表現に逃がす } from '../../共通/scripts/shared/決まった値.mjs';


const { placementRules, STYLE_FILE } = search;
const { TEMPLATE_SPAN, isClassAttr } = uiFiles;

// ---- 部品の規則の対象の要素の集まり ----
// 文字の並びを、正規表現の記号でなく文字として探すため、記号の前に逆スラッシュを追加する。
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
  const open = new RegExp(`<${正規表現に逃がす(tag)}(?![\\w:.-])(${ATTR}*?)(/?)>`, "gi");
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const attrs = m[1];
    // テンプレートのタグの文字は、クラスの名前として数えない。
    const classes = classesOf(attrs);
    const start = m.index;
    let end = open.lastIndex;
    if (!m[2] && !VOID.has(tag.toLowerCase())) {
      // 入れ子の同じタグを数えて、対になる閉じタグを見つけるため、開きタグと閉じタグの両方に当てる。
      const close = new RegExp(`<(/?)${正規表現に逃がす(tag)}(?![\\w:.-])${ATTR}*?(/?)>`, "gi");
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

export { parseScope, parseBuild, elementsOf, inScope, scopeTargets, STYLE };

export const HEAD_WORDS = ['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'];
// レビュアー 1 人が 1 回で全文を読めるファイルの数として、束 1 つのファイルを 20 本までにする。
export const BUNDLE_SIZE = 20;
// 画面の写真と測った値で確かめる規則の、確かめる場所の値。
const SCREEN_WHERE = ['画面', 'コードと画面'];
const NONE = 'なし';

// Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
const slash = (p) => p.split(path.sep).join('/');
// 規則の並びを、DESIGN.md の形の節の順、同じ節の中は番号の数の順にする(Colors-02 を Colors-10 より前にする)。
const sectionIndex = (s) => { const i = HEAD_WORDS.indexOf(s); return i < 0 ? HEAD_WORDS.length : i; };
const numberOf = (id) => Number(String(id).split('-').pop()) || 0;
export const ruleOrder = (a, b) => sectionIndex(a.section) - sectionIndex(b.section) || numberOf(a.id) - numberOf(b.id);
// レビュアーに渡すパスと、下調べの file のパスを同じ書き方で比べるため、絶対パスにして区切りを「/」にそろえる。
const norm = (p) => slash(path.resolve(String(p)));

export function makeBundles(pairs, rules, hits, urlCount, scope = { rules: [], targets: [] }) {
  // 同じ入力から、いつも同じ指示文ができるように、DESIGN.md の節の順と番号の順に並べる
  const ordered = [...rules].sort(ruleOrder);
  const sectionOf = new Map(ordered.map((r) => [r.id, r.section]));
  // パスの名前の順は、機械とロケールによらず同じ並びにするため、文字の符号の順で比べる。
  const files = [...pairs].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const placement = placementRules(ordered);
  const bundles = [];
  for (let i = 0; i < files.length; i += BUNDLE_SIZE) {
    // ファイルに当てる節は、step 5-2 が組に書いた順のまま渡す。
    const part = files.slice(i, i + BUNDLE_SIZE).map((p) => ({ file: p.file, sections: [...p.sections] }));
    // ボタンの位置の規則がどの節にあっても突き合わせるため、見た目のファイルと、下調べでその規則が当たったファイルには、その節を追加する。
    for (const p of part) {
      for (const r of placement) {
        const hit = hits.some((h) => h.rule_id === r.id && norm(h.file) === norm(p.file));
        if ((STYLE_FILE.test(p.file) || hit) && !p.sections.includes(r.section)) p.sections.push(r.section);
      }
    }
    const number = bundles.length + 1;
    const used = new Set(part.flatMap((p) => p.sections));
    // 画面のパスがあるときは、確かめる場所が「画面」だけの規則を、コードで確かめる規則から除く(画面で確かめる)。画面のパスがないときは、節の規則をすべて入れる。
    const code = ordered.filter((r) => used.has(r.section) && !(urlCount > 0 && r.where === '画面')).map((r) => r.id);
    const screen = number === 1 && urlCount > 0 ? ordered.filter((r) => SCREEN_WHERE.includes(r.where)).map((r) => r.id) : NONE;
    const sectionsByFile = new Map(part.map((p) => [norm(p.file), p.sections]));
    // 下調べで当たった箇所のうち、その規則の節を、そのファイルに当てた件だけを束に添える。今の規則の一覧にない番号の件は、節が決まらないので添えない。
    const bundleHits = hits.filter((h) => sectionsByFile.has(norm(h.file)) && sectionOf.has(h.rule_id) && sectionsByFile.get(norm(h.file)).includes(sectionOf.get(h.rule_id)));
    // 部品の規則(対象の要素の集まりを持つ規則)は、束のファイルの中の対象の要素だけを、規則ごとに束に添える。対象の要素が 0 件の規則も添える。
    const bundleFiles = new Set(part.map((p) => norm(p.file)));
    const scoped = scope.rules.filter((s) => code.includes(s.rule_id)).map((s) => ({
      rule_id: s.rule_id,
      description: s.description,
      targets: scope.targets.filter((x) => x.rule_id === s.rule_id && bundleFiles.has(norm(x.file))).map(({ file, line, line_end, tag, classes }) => ({ file, line, line_end, tag, classes })),
    }));
    bundles.push({ number, code_rules: code, screen_rules: screen, files: part, hits: bundleHits, scoped });
  }
  return bundles;
}

export function main(argv) {
  try {
    if (argv.length !== 1) throw new StopError(2, 'make-bundles.mjs の引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/make-bundles.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const [tmp] = argv;
    const pairs = readShaped(path.join(tmp, '画面のファイルと当てる節の組.json'), '画面のファイルと当てる節の組', 'step 5-2');
    const design = readShaped(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'DESIGN.mdの規則の一覧', 'step 4-2 の read-design-md.mjs');
    const hits = readShaped(path.join(tmp, '下調べで当たった箇所.json'), '下調べで当たった箇所', 'step 5-3 の search-violation-examples.js');
    const input = readShaped(path.join(tmp, '確定した入力.json'), '確定した入力', 'step 2-4 の resolve-inputs.mjs');
    // 組を束に入れられるかは、references/まとめ.sql/束に入れる組の確かめ.sql が決める
    const [bad] = judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', 'まとめ.sql/束に入れる組の確かめ.sql'), inputs: { 組: { 中身: pairs }, 範囲: { 中身: input.調べる範囲 } } }).問題;
    if (bad) throw new StopError(1, bad.理由, bad.直し方);
    const urls = input['画面のパスの一覧'];
    // 部品の規則の対象の要素の集まりは、AI でなくスクリプトが決める。
    let scope;
    try {
      scope = scopeTargets(design.rules, pairs.map((p) => p.file));
    } catch (e) {
      throw new StopError(2, e.reason ?? `画面のファイルを読めない(${e.code ?? e.message.split('\n')[0]})`, '画面のファイルの権限を確かめてから、もう一度実行する。');
    }
    const bundles = makeBundles(pairs, design.rules, hits, urls.length, scope);
    const by = 'step 5-5 の make-bundles.mjs';
    writeShaped(path.join(tmp, '部品の規則の対象.json'), '部品の規則の対象', scope, by);
    writeShaped(path.join(tmp, '照合の束の一覧.json'), '照合の束の一覧', bundles, by);
    process.stdout.write(JSON.stringify({ 束の数: bundles.length, '画面のパスの数': urls.length }) + '\n');
    return 0;
  } catch (e) {
    return reportStop(e, 'make-bundles.mjs');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
