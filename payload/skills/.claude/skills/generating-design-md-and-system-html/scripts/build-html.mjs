#!/usr/bin/env node
// 目的: プロジェクトの直下の DESIGN.md、DESIGN.mdの決定の記録.json、画面の見た目の現状調査結果.json、リポジトリの css から、人が見て確かめるデザインシステムの HTML を、外のファイルを読まない 1 ファイルとして結果のフォルダに書く。1 枚目は、決定の記録の値と部品の基本の作りで描いた見本の画面(決めた部品の同じタグの最初の要素の横には「決めた」の実線の囲み、決めていない部品の上か横には「決めていない」の点線の囲み、外の仕組みの CSS で見た目が決まる部品の上か横にはその点線の囲みを置く。見本の画面の部品の使いみちに当たらない決めた部品は、説明の段落に挙げる。見本の画面の部品から部品の説明へ移れる)で、2 枚目から、概要、色、文字、余白と角と影と動き、値を入れていない項目、部品(部品の行ごとに 1 画面。使わない作りは見本を描かず、「使わない」と書いて並べる)、部品に結び付かない規則、保留の部品の章を切り替える
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<作った日時>"
// 読むもの: <プロジェクトのフォルダ>/DESIGN.md、find-inputs.mjs が決める決定の記録、画面の見た目の現状調査結果.json、css と、スキルのフォルダの ../共通/assets/skill-output.css と ../共通/assets/skill-output-theme.js と assets/見本の画面.html(find-inputs.mjs が、読む前に形とつながりを確かめる)。部品の build-html.mjs が、../共通/assets/標準のタグの名前.json と ../共通/assets/画面のファイルの書き方.json を、references/ の同じ名前の形のファイル(標準のタグの名前.schema.json、画面のファイルの書き方.schema.json)で確かめてから読む
// 書くもの: <結果のフォルダ>/デザインシステム.html。標準出力に {"HTML", "見本の数", "保留の数", "消した数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は入力を読めない(find-inputs.mjs と同じ理由)。2 は呼び出しの誤りか、書けない
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { findInputs, InputStop, sha12 } from './find-inputs.mjs';
import { parseDecisions, compareGroups, LOOK_FIELDS } from './read-decisions.mjs';
import { AssetError, once, readAsset } from '../../共通/scripts/read-asset.mjs';
import { TOKEN_KEYS, TYPO_PROPS, parseFrontMatter, splitFrontMatter, tokensOf, readRuleBlocks } from '../../共通/scripts/design-md-parse.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { esc } from '../../共通/scripts/build-report.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { 正規表現に逃がす } from '../../共通/scripts/shared/決まった値.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---- design-md-parse ----
export { TOKEN_KEYS, TYPO_PROPS, stripComment, parseFrontMatter, splitFrontMatter, tokensOf } from '../../共通/scripts/design-md-parse.mjs';
// 規則の塊が持つ 5 つの行の頭の語。
export const BLOCK_ROWS = ['出典', '重さ', '確かめる場所', '合格の例', '違反の例'];
// 規則の塊が、あるときだけ持つ行の頭の語。持たない規則は、形に合わない点にしない。
export const OPTIONAL_ROWS = ['決まりの対象'];
const DELETED = '(消した規則)';

// reason は止まった理由、next はユーザーが次にすること。終了は終了コード。
export class DesignFormError extends Error {
  constructor(reason, next) { super(reason); this.reason = reason; this.next = next; }
}
// ひな形の部品の使いみち、値を入れていない項目、作りの保留の合否は、決まり/まとめ.sql/デザインシステムを作るときの判定.sql が決める
function judgeHtml(事実) {
  const r = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/デザインシステムを作るときの判定.sql'), inputs: { 事実: { 中身: 事実 } } });
  const [p] = r.問題;
  if (p) throw Object.assign(new Error(p.理由), { next: p.直し方, 終了: p.終了 });
  return r.出す物;
}

export function readDesign(text) {
  // 行の番号を、改行が CRLF のファイルでも同じにする。
  const fileLines = text.split(/\r?\n/);
  // 合否は 共通の 決まり/まとめ.sql/DESIGN.mdの形の確かめ.sql が決める。中止する点があるときは DesignFormError を投げる
  const judged = (設計) => {
    const r = judgeSync({ rules: path.join(HERE, '../../共通/scripts/決まり/まとめ.sql/DESIGN.mdの形の確かめ.sql'), inputs: { 設計: { 中身: 設計 } } });
    const [p] = r.問題;
    if (p) throw Object.assign(new DesignFormError(`${p.理由}。`, p.直し方), { 終了: p.終了 });
    return r.出す物.合わない点;
  };
  // front matter が読めないかは 決まり/まとめ.sql/front matterの形の確かめ.sql が決める
  const frontStop = (事実) => {
    const why = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/front matterの形の確かめ.sql'), inputs: { 事実: { 中身: 事実 } } }).出す物.読めない;
    if (why !== null) judged({ 読めない: why });
  };
  const fm = splitFrontMatter(fileLines);
  frontStop({ ある: Boolean(fm) });
  let front;
  try {
    front = parseFrontMatter(fm.lines, 2);
  } catch (e) {
    judged({ 読めない: e.message });
  }
  frontStop({ 型: front === null ? 'null' : Array.isArray(front) ? 'array' : typeof front });
  const { headings, heads, rules } = readRuleBlocks(fileLines, fm.bodyStart, { rowNames: [...BLOCK_ROWS, ...OPTIONAL_ROWS], deleted: DELETED });
  const mismatches = judged({ 読めない: null, front, 見出し: headings, 規則の見出し: heads, 規則: rules.map((r) => ({ id: r.id, line: r.line, rows: [...new Set(r.rows)] })) });
  return {
    rules: rules.map(({ rows, ...r }) => r),
    front,
    tokens: tokensOf(front),
    mismatches,
  };
}

// ---- sample-parts ----
export const WORD = '(文言)';
const TAG_LIST = once(() => readAsset('標準のタグの名前'));
const STANDARD_TAGS = once(() => new Set([...TAG_LIST().HTML, ...TAG_LIST().SVG].map((t) => t.toLowerCase())));
// テンプレートの区切り(開きと閉じの組)は、設定の JSON(../共通/assets/画面のファイルの書き方.json)の「テンプレートの区切り」から読む。
const RULES = once(() => readAsset('画面のファイルの書き方'));
// テンプレートの区切りの記号を、正規表現の記号として読ませない。
const TEMPLATE_DELIMITERS = once(() => RULES()['テンプレートの区切り'].map(([open, close]) => new RegExp(`${正規表現に逃がす(open)}[\\s\\S]*?${正規表現に逃がす(close)}`, 'g')));
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

// css の url() と @import のうち、data: でないもの(と # で始まる参照でないもの)を消す。url() は none にし、@import は規則ごと消す。
export function cleanCss(css) {
  let removed = 0;
  // CSS の @import は、外のファイルを読み込むので消す。
  let out = css.replace(/@import\b[^;]*;/gi, (m) => {
    // data: の取り込みは、外を読まないので残す。
    if (/url\(\s*["']?data:/i.test(m) || /@import\s+["']data:/i.test(m)) return m;
    removed++;
    return '';
  });
  // url() の引数は、二重引用符、一重引用符、引用符なしの 3 つの書き方がある。
  out = out.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi, (m, a, b, c) => {
    const arg = (a ?? b ?? c ?? '').trim();
    // data: と、文書の中を指す「#…」は、外を読まない。
    if (/^data:/i.test(arg) || arg.startsWith('#')) return m;
    removed++;
    return 'none';
  });
  return { css: out, removed };
}

// 引用の中のテンプレートのタグ(設定の JSON の「テンプレートの区切り」のすべての組で囲まれた部分、標準のタグにない名前の自己閉じタグ(例: <x-widget … />)、{ … })を「(文言)」にする。標準のタグは、HTML と SVG の標準のタグの名前の一覧に、大文字と小文字を区別せずにある名前とする。keep に渡したタグの名前(取り出す作りのタグ)の自己閉じタグは残す。
export function neutralizeTemplates(quote, keep = null) {
  const kept = (name) => STANDARD_TAGS().has(name.toLowerCase()) || (keep !== null && name.toLowerCase() === keep.toLowerCase());
  const text = TEMPLATE_DELIMITERS().reduce((t, re) => t.replace(re, WORD), quote);
  return text
    // 標準のタグにない名前の自己閉じタグは、画面に描けないので、文言に置き換える。
    .replace(/<([A-Za-z][\w:.-]*)(?=[\s/])[^<>]*\/>/g, (m, name) => (kept(name) ? m : WORD))
    // 残った波括弧の式も、画面には値が出る場所なので、文言に置き換える。
    .replace(/\{[^{}]*\}/g, WORD);
}

// 見本に入れる断片から、外を読む要素と属性と、スクリプトの起動を消す。消した url() の数を返す。
export function sanitizeFragment(html) {
  let out = html
    // 見本は、引用の中のコードを動かさず、外のファイルを読まない。そのため、次の 5 行で、script、外を読む要素、外を読む属性、イベントの属性、リンクの先を除く。
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<(?:link|iframe|object|embed)\b[^>]*>(?:\s*<\/(?:iframe|object)\s*>)?/gi, '')
    .replace(/\s(?:src|srcset|poster|action|formaction|data)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\shref\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, ' href="#"');
  const c = cleanCss(out);
  return { html: c.css, removed: c.removed };
}

// 作り「タグ[属性=値].クラス.クラス」を、タグと属性の条件とクラスの集まりにする。属性の値は、引用符の有無を問わない。値のない属性の条件は value が null。
const CONDITION = /\[\s*([^\]=\s]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\]]*?))\s*)?\]|\.([^.[\]]+)/g;
export function parseBuild(build) {
  // 作りの名前「button.btn[type=…]」の、タグの部分だけを取る。
  const tag = build.match(/^[^.[]*/)[0];
  const classes = [];
  const attrs = [];
  for (const m of build.slice(tag.length).matchAll(CONDITION)) {
    if (m[5] !== undefined) classes.push(m[5]);
    else attrs.push({ name: m[1].toLowerCase(), value: m[2] ?? m[3] ?? m[4] ?? null });
  }
  return { tag: tag.toLowerCase(), classes, attrs };
}

// 開きタグの属性の文が、すべての属性の条件に合うか。
export function matchesAttrs(text, conditions) {
  const found = new Map();
  // 属性は、値の引用符が 3 通り(二重、一重、なし)と、値のない書き方がある。
  for (const m of text.matchAll(/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) found.set(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '');
  return conditions.every((c) => found.has(c.name) && (c.value === null || found.get(c.name) === c.value));
}

// タグの名前の記号を、正規表現の記号として読ませない。

const classesOf = (attrs) => {
  // クラスの値は、二重引用符と一重引用符のどちらの書き方もある。
  const m = attrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  return m ? (m[1] ?? m[2]).split(/\s+/).filter((t) => t !== '' && t !== WORD) : [];
};

// 引用から、作りに当たる要素(開きタグから閉じタグまで)を取り出す。クラスの集まりが同じ開きタグを先に探し、なければ作りのクラスをすべて含む開きタグを探す。ないときは null。
export function extractElement(quote, build) {
  const { tag, classes, attrs } = parseBuild(build);
  const text = neutralizeTemplates(quote, tag);
  // 属性の値の中の「>」で、開きタグが切れないようにする。
  const open = new RegExp(`<${正規表現に逃がす(tag)}\\b((?:"[^"]*"|'[^']*'|[^>"'])*)>`, 'gi');
  const found = [...text.matchAll(open)].filter((m) => matchesAttrs(m[1], attrs)).map((m) => ({ m, cls: classesOf(m[1]) }));
  const same = (a, b) => a.length === b.length && a.every((c) => b.includes(c));
  const hit = found.find((f) => same(f.cls, classes)) ?? found.find((f) => classes.every((c) => f.cls.includes(c)));
  if (!hit) return null;
  const start = hit.m.index;
  const afterOpen = start + hit.m[0].length;
  let html;
  // 閉じタグを持たない要素は、開きタグだけを見本にする。
  if (VOID.has(tag) || /\/\s*>$/.test(hit.m[0])) html = hit.m[0];
  else {
    // 同じタグの入れ子を数えて、対になる閉じタグを見つける。
    const scan = new RegExp(`<${正規表現に逃がす(tag)}\\b[^>]*>|</${正規表現に逃がす(tag)}\\s*>`, 'gi');
    scan.lastIndex = afterOpen;
    let depth = 1;
    let end = -1;
    for (let m = scan.exec(text); m; m = scan.exec(text)) {
      if (m[0].startsWith('</')) depth--;
      // 自己閉じの開きタグは、入れ子の深さに数えない。
      else if (!/\/\s*>$/.test(m[0])) depth++;
      if (depth === 0) { end = m.index + m[0].length; break; }
    }
    html = end > 0 ? text.slice(start, end) : `${hit.m[0]}${WORD}</${tag}>`;
  }
  const clean = sanitizeFragment(html);
  let out = clean.html;
  if (tag === 'th' || tag === 'td') out = `<table><tbody><tr>${out}</tr></tbody></table>`;
  else if (tag === 'tr') out = `<table><tbody>${out}</tbody></table>`;
  return { html: out, removed: clean.removed };
}

// ---- sample-screen ----
export const SCREEN_FILE = path.join(HERE, '..', 'assets', '見本の画面.html');
export const MARK_UNDECIDED = '決めていない';
export const MARK_EXTERNAL = '見た目は外の仕組みの CSS で決まる';
export const MARK_DECIDED = '決めた';
// 決定の記録の項目「画面に出た部品の見た目」を持つ部品の使いみちの状態。見た目は、その決定の見た目の 10 の欄で描く。
export const MARK_MEASURED = '決めた(画面で測った)';
export { esc };
// AI が HTML を読んで部品の状態を見分けるための属性。値は部品の名前(TAG_NAMES)。決めた部品には付けない。
export const AI_ATTRS = { [MARK_UNDECIDED]: 'data-undecided', [MARK_EXTERNAL]: 'data-external-style' };

// タグと部品の使いみちの固定の表。部品の使いみちは、見本の画面のひな形の {{<部品の使いみち>|文言}} の名前と同じにする。
export const ROLES = {
  title: { tag: 'h1', label: '画面の題名' },
  'toolbar-back': { tag: 'button', attrs: { type: 'button' }, label: 'ツールバーの戻るボタン' },
  'toolbar-print': { tag: 'button', attrs: { type: 'button' }, label: 'ツールバーの印刷ボタン' },
  'search-text': { tag: 'input', attrs: { type: 'text' }, label: '検索条件のテキストボックス' },
  'search-select': { tag: 'select', label: '検索条件のセレクト' },
  'search-date': { tag: 'input', attrs: { type: 'date' }, label: '検索条件の日付' },
  'search-submit': { tag: 'button', attrs: { type: 'button' }, label: '検索ボタン' },
  'search-clear': { tag: 'button', attrs: { type: 'button' }, label: 'クリアボタン' },
  message: { tag: 'div', neutral: 'ds-message', label: 'メッセージの欄' },
  'list-table': { tag: 'table', label: '一覧の表' },
  'th-text': { tag: 'th', label: '一覧の見出し(文字の列)' },
  'th-number': { tag: 'th', label: '一覧の見出し(数値の列)' },
  'th-date': { tag: 'th', label: '一覧の見出し(日付の列)' },
  'td-text': { tag: 'td', label: '一覧のセル(文字の列)' },
  'td-number': { tag: 'td', label: '一覧のセル(数値の列)' },
  'td-date': { tag: 'td', label: '一覧のセル(日付の列)' },
  'pager-link': { tag: 'a', attrs: { href: '#' }, label: 'ページ送りのリンク' },
  'action-submit': { tag: 'button', attrs: { type: 'button' }, label: '下の操作の登録ボタン' },
  'action-back': { tag: 'button', attrs: { type: 'button' }, label: '下の操作の戻るボタン' },
};
// 点線の囲みに書く部品の名前。点線の囲みはタグごとに 1 つなので、タグから引く。
export const TAG_NAMES = { h1: '画面の題名', button: 'ボタン', input: '入力欄', select: '選択欄', div: 'メッセージの欄', table: '一覧の表', th: '一覧の見出しのセル', td: '一覧のセル', a: 'ページ送りのリンク' };
const STANDARD = new Set(['h1', 'button', 'input', 'select', 'div', 'table', 'th', 'td', 'a']);
// 部品の仕組みのタグ(標準のタグでないタグ)の名前から、見本の画面の標準のタグへ対応させる固定の表。
const TAG_HINTS = [[/button|btn/i, 'button'], [/select/i, 'select'], [/date|input|text|field/i, 'input'], [/table/i, 'table'], [/(^|[-_])th|head/i, 'th'], [/(^|[-_])td|cell/i, 'td'], [/link|anchor/i, 'a'], [/title|heading/i, 'h1'], [/message|alert|notice/i, 'div']];
export const standardTag = (tag) => { const t = String(tag).toLowerCase(); return STANDARD.has(t) ? t : TAG_HINTS.find(([re]) => re.test(t))?.[1] ?? null; };

// 決めた値のうち、見本の画面の中立の見た目が使うもの(トークンと、使う場所の文)。
export const TOKEN_USES = [
  ['colors.primary', 'ボタンの背景とリンクの色'],
  ['colors.on-primary', 'ボタンの文字の色'],
  ['colors.text', '本文の文字の色'],
  ['colors.surface', '画面の背景の色'],
  ['colors.border', '入力欄と表の枠線の色'],
  ['colors.error', 'メッセージの欄の枠線の色(誤りを知らせる色)'],
  ['typography.body-md.fontFamily', '本文の書体'],
  ['typography.body-md.fontSize', '本文の文字の大きさ'],
  ['typography.body-md.lineHeight', '本文の行の高さ'],
  ['typography.headline-lg.fontSize', '画面の題名の文字の大きさ'],
  ['typography.headline-lg.fontWeight', '画面の題名の文字の太さ'],
  ['spacing.sm', '部品どうしの間の余白'],
  ['spacing.md', '入力欄とセルの内側の余白'],
  ['rounded.sm', 'ボタンと入力欄の角'],
  ['rounded.md', 'メッセージの欄の角'],
  ['elevation.sm', 'メッセージの欄の影'],
];
// CSS の変数の名前に「.」を使えない。
export const varName = (token) => `--ds-${token.replace(/\./g, '-')}`;
const v = (token, fallback) => `var(${varName(token)},${fallback})`;

// 見本の画面の、中立の見た目。:where で優先度を下げ、プロジェクトの css とクラスの指定が勝つようにする。決めた値は、変数で入る。
export function baseCss() {
  return `:where(body){margin:0;padding:${v('spacing.md', '16px')};background:${v('colors.surface', '#ffffff')};color:${v('colors.text', '#333333')};font-family:${v('typography.body-md.fontFamily', 'sans-serif')};font-size:${v('typography.body-md.fontSize', '14px')};line-height:${v('typography.body-md.lineHeight', '1.5')}}
:where(h1){margin:0 0 ${v('spacing.sm', '8px')};font-size:${v('typography.headline-lg.fontSize', '22px')};font-weight:${v('typography.headline-lg.fontWeight', 'bold')}}
:where(.ds-toolbar,.ds-search-actions,.ds-actions,.ds-pager){display:flex;gap:${v('spacing.sm', '8px')};align-items:center;margin:${v('spacing.sm', '8px')} 0}
:where(.ds-field){display:flex;flex-wrap:wrap;gap:${v('spacing.sm', '8px')};align-items:center;margin:${v('spacing.sm', '8px')} 0}
:where(button){padding:${v('spacing.sm', '8px')} ${v('spacing.md', '16px')};border:1px solid ${v('colors.border', '#9ca3af')};border-radius:${v('rounded.sm', '2px')};background:${v('colors.primary', '#e5e7eb')};color:${v('colors.on-primary', '#374151')};font:inherit}
:where(input,select){padding:${v('spacing.sm', '8px')};border:1px solid ${v('colors.border', '#9ca3af')};border-radius:${v('rounded.sm', '2px')};font:inherit}
:where(a){color:${v('colors.primary', '#374151')}}
:where(table){border-collapse:collapse;width:100%;margin:${v('spacing.sm', '8px')} 0}
:where(th,td){padding:${v('spacing.md', '8px')};border:1px solid ${v('colors.border', '#d1d5db')};text-align:left}
:where(.ds-message){padding:${v('spacing.md', '8px')};border:1px solid ${v('colors.error', '#d1d5db')};border-radius:${v('rounded.md', '2px')};box-shadow:${v('elevation.sm', 'none')}}
.ds-mark{display:inline-block;margin-left:4px;padding:0 4px;border:1px dashed #6b7280;background:#f3f4f6;color:#374151;font:12px/1.6 sans-serif;overflow-wrap:anywhere}
@media (max-width:480px){:where(th,td){padding:4px;overflow-wrap:anywhere}}
.ds-mark[data-ds-mark="決めた"]{border:1px solid #15803d;background:#f0fdf4;color:#14532d}
.ds-mark[data-ds-mark="決めた(画面で測った)"]{border:1px solid #15803d;background:#f0fdf4;color:#14532d}
.ds-mark-row{margin:4px 0}
.ds-stack{display:inline-flex;flex-direction:column;align-items:flex-start;gap:2px}
`;
}

// 決めた値の変数の宣言。決めたトークンだけを書く。
export function varsCss(values) {
  // 値が CSS の宣言の外に出ないように、区切りになる文字を除く。
  return `:root{${values.map((d) => `${varName(d.token)}:${String(d.value).replace(/[;{}<>\\]/g, '')}`).join(';')}}`;
}

// 部品の決定から、タグごとの「基本の作りを持つ部品」を選ぶ。同じタグ(の対応先)に 2 つ以上のまとまりがあるときは、まとまりの番号が小さい方とする。
function partFor(std, parts) {
  return parts
    .filter((p) => standardTag(p.tag) === std && p.builds.some((b) => b.kind === '基本'))
    // 同じタグの決定が 2 件以上あるときは、まとまりの番号の小さい決定を、見本の基本の作りにする。
    .sort((a, b) => compareGroups(a.group, b.group))[0] ?? null;
}

// 見本の画面の部品の使いみちに当たらない決めた部品(基本の作りを持つ部品のうち、どの部品の使いみちにも使われない部品。同じタグの対応先に 2 つ以上のまとまりがあるときの、まとまりの番号が大きい部品も含む)。
export function undrawnParts(parts, looks = []) {
  // 画面に出た見た目の決定を持つ独自のタグの部品は、その使いみちの見本の部品に当てはめて描くので、描けない部品に挙げない。
  const viaLook = (p) => looks.some((l) => l.tag === p.tag.toLowerCase());
  const drawn = new Set([...new Set(Object.values(ROLES).map((r) => r.tag))].map((std) => partFor(std, parts)?.id).filter(Boolean));
  return parts.filter((p) => p.builds.some((b) => b.kind === '基本') && !drawn.has(p.id) && !viaLook(p));
}

// 部品の使いみち(標準のタグ)に当たる、画面に出た見た目の決定。独自のタグの部品の決定も、標準のタグで当てはめる。
export const lookFor = (std, looks = []) => looks.find((l) => l.std === std) ?? null;

// 画面に出た見た目の横に書く文。
export const measuredMarkText = (look) => `${MARK_MEASURED}: ${look.use}`;

// 画面に出た見た目の決定の値を、描く部品の CSS にする。:where の中立の見た目とプロジェクトの CSS より優先するよう、属性を 2 つ持つセレクタにする。値に入れられない文字は除く。
const lookValue = (v) => String(v).replace(/[;{}<>\\"]/g, '');
export function looksCss(looks = []) {
  const props = { 背景の色: 'background-color', 文字の色: 'color', 書体: 'font-family', 文字の大きさ: 'font-size', 文字の太さ: 'font-weight', 行の高さ: 'line-height', 内側の余白: 'padding', 外側の余白: 'margin', 枠線: 'border', 角の丸み: 'border-radius' };
  return looks.map((l) => `[data-ds-look="${l.use}"][data-ds-role]{${LOOK_FIELDS.map((k) => `${props[k]}:${lookValue(l.look[k])}`).join(';')}}`).join('\n');
}

// 部品の「決めた」と示すところに書く文。
export const decidedMarkText = (spec, part, build) => `${MARK_DECIDED}: ${TAG_NAMES[spec.tag]}(${part.tag} ${part.group}、${part.id}、基本の作り ${build.build})`;

// 標準のタグの部品の状態を、決定の記録の部品と画面の見た目の現状調査結果から決める。描くときと確かめるときで同じ決め方を使う。
export function partState(std, parts, inventory, looks = []) {
  const invParts = inventory?.['部品'] ?? [];
  const classInfo = inventory?.['クラス'] ?? {};
  const part = partFor(std, parts);
  const look = lookFor(std, looks);
  if (look) {
    const build = part?.builds.find((b) => b.kind === '基本') ?? null;
    return { state: MARK_MEASURED, part, build, pb: build ? parseBuild(build.build) : null, look };
  }
  if (!part) return { state: MARK_UNDECIDED, part: null, build: null };
  const build = part.builds.find((b) => b.kind === '基本');
  const pb = parseBuild(build.build);
  const mechanism = invParts.some((c) => String(c['タグ']).toLowerCase() === part.tag.toLowerCase() && c['仕組みのタグ'] === true);
  const undefinedOnly = pb.classes.length > 0 && pb.classes.every((c) => classInfo[c]?.['定義がある'] === false);
  return { state: mechanism || undefinedOnly ? MARK_EXTERNAL : '決めた', part, build, pb };
}

// 見本の画面を描く。decisions は parseDecisions の結果、inventory は画面の見た目の現状調査結果の中身。
export function renderScreen({ decisions, inventory, template = fs.readFileSync(SCREEN_FILE, 'utf8') }) {
  const parts = decisions?.parts ?? [];
  const looks = decisions?.looks ?? [];
  const slots = [];
  const marked = new Set();
  const decide = (std) => partState(std, parts, inventory, looks);
  const element = (role, content, closeOnly) => {
    const spec = ROLES[role];
    const d = decide(spec.tag);
    const tag = d.part && standardTag(d.part.tag) !== d.part.tag.toLowerCase() ? d.part.tag.toLowerCase() : spec.tag;
    if (closeOnly) return `</${tag}>`;
    const attrs = { ...(spec.attrs ?? {}) };
    const classes = [...(spec.neutral ? [spec.neutral] : []), ...(d.pb ? d.pb.classes : [])];
    for (const a of d.pb?.attrs ?? []) attrs[a.name] = a.value;
    const attrText = Object.entries(attrs).map(([k, val]) => (val === null ? ` ${k}` : ` ${k}="${esc(val)}"`)).join('');
    const forAi = AI_ATTRS[d.state] ? ` ${AI_ATTRS[d.state]}="${esc(TAG_NAMES[spec.tag])}"` : '';
    const data = ` data-ds-role="${role}" data-ds-state="${esc(d.state)}"${d.part ? ` data-ds-part="${d.part.id}"` : ''}${d.look ? ` data-ds-look="${esc(d.look.use)}"` : ''}${forAi}`;
    const cls = classes.length ? ` class="${esc(classes.join(' '))}"` : '';
    slots.push({ role, tag: spec.tag, state: d.state, part: d.part?.id ?? null, build: d.build?.build ?? null });
    // 点線の囲みは、同じタグの最初の部品だけに付ける。
    const key = `${spec.tag}|${d.state}`;
    const needMark = !marked.has(key);
    if (needMark) marked.add(key);
    const markText = d.state === MARK_MEASURED ? measuredMarkText(d.look) : d.state === MARK_DECIDED ? decidedMarkText(spec, d.part, d.build) : `${d.state}: ${TAG_NAMES[spec.tag]}`;
    const mark = needMark ? `<span class="ds-mark" data-ds-mark="${esc(d.state)}">${esc(markText)}</span>` : '';
    return { tag, open: `<${tag}${cls}${attrText}${data}`, mark, spec };
  };
  // 幅いっぱいに並ぶ部品の点線の囲みは上の行に、ほかの部品の点線の囲みはすぐ横(表のセルは中)に置く。
  const above = (mark) => (mark ? `<div class="ds-mark-row">${mark}</div>` : '');
  // 入力欄と選択欄の点線の囲みは、折り返しても離れないように、部品と縦にまとめる。
  const stacked = (mark, control) => (mark ? `<span class="ds-stack">${mark}${control}</span>` : control);
  // 固定の見本の画面の置き場は、{{名前}}、{{open:名前|属性}}、{{close:名前}} の 3 つの形である。
  const slot = /\{\{(open:|close:)?([a-z-]+)(?:\|([^}]*))?\}\}/g;
  judgeHtml({ 使いみち: [...template.matchAll(slot)].map(([, , 役]) => ({ 役, 型: typeof ROLES[役] })) });
  const html = template.replace(slot, (all, kind, role, content = '') => {
    if (kind === 'close:') return `${element(role, '', true)}`;
    const e = element(role, content, false);
    if (kind === 'open:') return `${above(e.mark)}${e.open}>`;
    if (e.spec.tag === 'input') return stacked(e.mark, `${e.open} value="${esc(content)}">`);
    if (e.spec.tag === 'select') return stacked(e.mark, `${e.open}>${content.split(',').map((o) => `<option>${esc(o)}</option>`).join('')}</${e.tag}>`);
    if (e.spec.tag === 'th' || e.spec.tag === 'td') return `${e.open}>${esc(content)}${e.mark}</${e.tag}>`;
    if (e.spec.tag === 'h1' || e.spec.tag === 'div') return `${above(e.mark)}${e.open}>${esc(content)}</${e.tag}>`;
    return `${e.open}>${esc(content)}</${e.tag}>${e.mark}`;
  });
  const values = decisions?.values ?? [];
  const decidedTokens = values.map((d) => d.token);
  const tokenRows = TOKEN_USES.map(([token, use]) => {
    const d = values.find((x) => x.token === token);
    return { token, use, state: d ? '決めた' : MARK_UNDECIDED, value: d ? d.value : null };
  });
  const others = values.filter((d) => !TOKEN_USES.some(([t]) => t === d.token)).map((d) => ({ token: d.token, use: '見本の画面では使わない', state: '決めた', value: d.value }));
  return { html, slots, tokenRows: [...tokenRows, ...others], decidedTokens, css: `${baseCss()}${varsCss(values)}\n${looksCss(looks)}` };
}

const SKILL_OUTPUT_CSS = fs.readFileSync(スキル.part(path.join(HERE, '..', 'assets', 'skill-output.css')), 'utf8');
const SKILL_OUTPUT_THEME_JS = fs.readFileSync(スキル.part(path.join(HERE, '..', 'assets', 'skill-output-theme.js')), 'utf8');
// 共通の見た目の部品のクラスを、ページの枠(トークンのカード、コード、表、札)に当てる。srcdoc の中の見本は、エスケープされているので当たらない
const skin = (html) => html
  .replace(/<li data-token=/g, '<li class="so-card" data-token=')
  .replace(/<code>/g, '<code class="so-code">')
  .replace(/<table>/g, '<table class="so-table">')
  .replace(/<span class="mark">/g, '<span class="mark so-tag">');

export const SAMPLE_TEXT = 'あいうえお アイウエオ 漢字 ABC abc 0123';
export const HTML_NAME = 'デザインシステム.html';
// 決定の記録にあるはずの値の使いみち。DESIGN.md の colors にも決定の記録にもない値の使いみちを、「保留」と書いて並べる。
export const COLOR_ROLES = [['主の色', 'primary'], ['副の色', 'secondary'], ['強調の色', 'accent'], ['背景の色', 'surface'], ['文字の色', 'text'], ['エラーの色', 'error']];

// 決定の記録の値が、style 属性や CSS の宣言の外に出ないように、区切りになる文字を除く。
const safeCss = (v) => String(v).replace(/[;"'<>{}\\]/g, '');
// 色の比は、3 桁か 6 桁の 16 進の色だけから計算できる。
const isHex = (v) => typeof v === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v);

// 入れ子の対応を、名前を「.」でつないだ葉の一覧にする。
export function flatten(obj, prefix = '') {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));
}

const lum = (hex) => {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// 明るいほうを分子にするため、輝度の大きい順に並べる。
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// 規則を部品の行に結び付ける。出典の行の引用が部品の決定の番号(「D<番号>: 」)で始まればその決定の部品、規則の文がまとまりの id を含めばその部品、含まなければ合格の例の開きタグの作りが部品のどれかの作りと同じ部品、どちらでもなければ null。
export function bindRule(rule, parts) {
  // generating-design-decision-record は、部品の決定から作った規則の出典の引用を「D<決定の番号>: 」で始める。
  const decision = (rule.quote ?? '').match(/^(D\d+): /)?.[1];
  const decided = decision === undefined ? undefined : parts.find((p) => p.id === decision);
  if (decided) return { part: decided, build: null };
  let best = null;
  for (const p of parts) {
    // G01 が G012 に当たらないように、番号の前後の英数字を除く。
    const m = new RegExp(`(?<![A-Za-z0-9])${p.group}(?![0-9])`).exec(rule.text);
    if (m && (best === null || m.index < best.index)) best = { part: p, index: m.index };
  }
  if (best) return { part: best.part, build: null };
  // 合格の例の最初のコードの中だけを読む。コードの囲みがないときは、例の全文を読む。
  const code = (rule.pass_example.match(/`([^`]+)`/) ?? [null, rule.pass_example])[1];
  const open = code.match(/<([A-Za-z][\w-]*)\b([^>]*)>/);
  if (!open) return null;
  // クラスの値は、二重引用符と一重引用符のどちらの書き方もある。
  const cm = open[2].match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/);
  const classes = cm ? (cm[1] ?? cm[2]).split(/\s+/).filter(Boolean) : [];
  for (const p of parts) {
    for (const b of p.builds) {
      const pb = parseBuild(b.build);
      if (pb.tag === open[1].toLowerCase() && pb.classes.length === classes.length && pb.classes.every((c) => classes.includes(c)) && matchesAttrs(open[2], pb.attrs)) return { part: p, build: b.build };
    }
  }
  return null;
}

const where = (occ) => `${occ['ファイル']}:${occ['行']}`;
// 決定の根拠(ファイル、行、引用の組。ないときは null)を、画面に出す 1 つの文字列にする。
const evidenceText = (e) => (e ? `${e.file}:${e.line} ${e.quote}` : 'なし');
// ファイルの場所は、本文に出さず、「詳しい記録」の折りたたみの中に出す
const recordDetails = (t) => `<details class="more"><summary>詳しい記録</summary><code>${esc(t)}</code></details>`;
const evidenceHtml = (e) => (e ? `${esc(e.quote)} ${recordDetails(`${e.file}:${e.line}`)}` : 'なし');
const placesHtml = (p) => (p === 'なし' ? 'なし' : recordDetails(p));

export function documentOf(project, now) {
  const { inventory, paths } = findInputs(project);
  const designPath = path.join(project, 'DESIGN.md');
  let designText;
  try { designText = fs.readFileSync(designPath, 'utf8'); } catch { throw new InputStop(`DESIGN.md ${designPath} がない。`, 'generating-design-md-and-system-html の DESIGN.md の作成を先に行ってから、もう一度依頼する。'); }
  let design;
  try { design = readDesign(designText); } catch (e) { throw Object.assign(new InputStop(e.reason ?? `DESIGN.md を読めない(${e.message})。`, e.next ?? 'DESIGN.md を作り直してから、もう一度依頼する。'), { 終了: e.終了 }); }
  paths.版['DESIGN.md'] = sha12(Buffer.from(designText));
  const front = design.front;
  const decisions = paths['決定の記録'] ? parseDecisions(fs.readFileSync(paths['決定の記録'], 'utf8'), inventory) : null;
  const rules = design.rules.filter((r) => r.section === 'Components');
  let removed = 0;
  let cssText = '';
  for (const c of paths.css) { const r = cleanCss(fs.readFileSync(c, 'utf8')); removed += r.removed; cssText += `${r.css}\n`; }
  const flatColors = Object.fromEntries(flatten(front.colors));
  const invCounts = new Map();
  // 色の書き方の大文字と小文字、空白が違うだけの値を、同じ色として数える。
  for (const e of inventory['値']?.['色'] ?? []) invCounts.set(String(e['値']).toLowerCase().replace(/\s+/g, ''), (invCounts.get(String(e['値']).toLowerCase().replace(/\s+/g, '')) ?? 0) + (e['回数'] ?? 0));
  const menu = [];
  const screens = [];
  const add = (id, title, body, group) => { menu.push({ id, title, group }); screens.push(`<section id="${id}" class="view so-card" hidden><h2>${esc(title)}</h2>${body}</section>`); };

  // 1 見本の画面(1 枚目)
  const screen = renderScreen({ decisions, inventory });
  const partIds = [...new Set(screen.slots.map((x) => x.part).filter(Boolean))];
  const screenDoc = `<!doctype html><html><head><meta charset="utf-8"><style>${screen.css}\n${cssText}</style></head><body>${screen.html}<script>document.addEventListener('click',function(e){var t=e.target.closest('[data-ds-part]');if(t){e.preventDefault();parent.postMessage({dsPart:t.getAttribute('data-ds-part')},'*');}});function h(){parent.postMessage({dsHeight:Math.ceil(Math.max(document.documentElement.getBoundingClientRect().height,document.body.scrollHeight))},'*');}window.addEventListener('load',h);var w=window.innerWidth;window.addEventListener('resize',function(){if(window.innerWidth!==w){w=window.innerWidth;h();}});</script></body></html>`;
  const tokenList = screen.tokenRows.map((t) => `<li data-ds-token="${esc(t.token)}" data-ds-state="${esc(t.state)}"><code>${esc(t.token)}</code> ${esc(t.use)}: ${t.value === null ? `<span class="mark">${MARK_UNDECIDED}</span>` : `決めた値 <code>${esc(t.value)}</code>`}</li>`);
  const partLinks = partIds.map((id) => { const p = decisions.parts.find((x) => x.id === id); return `<li><button type="button" data-goto="part-${esc(id)}">${esc(p.tag)} ${esc(p.group)}(${esc(id)})の説明へ</button> 見本の画面の ${screen.slots.filter((x) => x.part === id).length} 個の部品</li>`; });
  const missingTags = [...new Set(screen.slots.filter((x) => x.state === MARK_UNDECIDED).map((x) => x.tag))];
  const externalTags = [...new Set(screen.slots.filter((x) => x.state === MARK_EXTERNAL).map((x) => x.tag))];
  const undrawn = undrawnParts(decisions?.parts ?? [], decisions?.looks ?? []);
  add('ch-screen', '見本の画面', `<p>決定の記録の値と、部品の基本の作りで描いた、全プロジェクトで同じ固定の見本の画面です。決めていない値と部品は、中立の見た目で描いています。決めた部品の同じタグの最初の要素の横には、「決めた」の実線の囲みを置いています。決めていない部品の上か横には、「${MARK_UNDECIDED}」の点線の囲みを置いています。外の仕組みの CSS でしか見た目が決まらない部品の上か横には、「${MARK_EXTERNAL}」の点線の囲みを置いています。</p>${(decisions?.looks ?? []).length > 0 ? `<p data-screen-measured>決定の記録に画面に出た見た目の決定がある部品の使いみちは、その見た目の値(背景の色、文字の色、書体、文字の大きさ、文字の太さ、行の高さ、内側の余白、外側の余白、枠線、角の丸み)で描き、同じタグの最初の要素の横に「${MARK_MEASURED}: <部品の使いみち>」の実線の囲みを置いています。</p>` : ''}<iframe class="screen" sandbox="allow-scripts" title="見本の画面" data-sample-screen srcdoc="${esc(screenDoc)}"></iframe><h3>この画面の部品の説明</h3><ul data-screen-parts>${partLinks.join('') || '<li>基本の作りを決めた部品がない</li>'}</ul><p data-screen-missing>${MARK_UNDECIDED}部品のタグ: ${esc(missingTags.join('、') || 'なし')} / ${MARK_EXTERNAL}部品のタグ: ${esc(externalTags.join('、') || 'なし')}</p><p data-screen-not-drawn>見本の画面に描けない決めた部品: ${esc(undrawn.map((p) => `${p.tag} ${p.group}(${p.id})`).join('、') || 'なし')}</p><h3>この画面が使う決めた値</h3><ul class="tokens">${tokenList.join('')}</ul>`);

  // 2 概要
  add('ch-overview', '概要', `<dl><dt>名前</dt><dd>${esc(front.name ?? 'なし')}</dd><dt>説明</dt><dd>${esc(front.description ?? 'なし')}</dd>`
    + `<dt>版(sha256 の先頭 12 桁)</dt><dd>DESIGN.md: ${esc(paths.版['DESIGN.md'])} / 決定の記録: ${esc(paths.版.決定の記録)} / 画面の見た目の現状調査結果.json: ${esc(paths.版['画面の見た目の現状調査結果.json'])}</dd>`
    + `<dt>作った日時</dt><dd>${esc(now)}</dd><dt>画面の見た目の現状調査結果の、部品の仕組みのタグ</dt><dd data-mechanism-tags>${esc([...new Set((inventory['部品'] ?? []).filter((c) => c['仕組みのタグ'] === true).map((c) => String(c['タグ'])))].join('、') || 'なし')}</dd><dt>埋めた CSS</dt><dd>${paths.css.length} 本</dd><dt>消した外部参照の数(css の画像の指定と取り込みの規則)</dt><dd data-removed>__REMOVED__</dd></dl>`);

  // 2 色
  const decisionValues = decisions?.values ?? [];
  const colorRows = Object.entries(flatColors).map(([name, v]) => {
    const dv = decisionValues.find((d) => d.token === name || d.token === `colors.${name}`);
    // 数えたときと同じそろえ方で引く。
    const n = invCounts.get(String(v).toLowerCase().replace(/\s+/g, ''));
    const band = isHex(v) ? `<div class="band" style="background:${esc(v)}"></div>` : '<div class="band none">帯を描けない値</div>';
    return `<li data-token="colors.${esc(name)}">${band}<b>${esc(name)}</b> <code>${esc(v)}</code><br>決定の記録の根拠: ${dv ? evidenceHtml(dv.evidence) : '決定の記録にない'}<br>画面の見た目の現状調査結果の回数: ${n === undefined ? '画面の見た目の現状調査結果に出現なし' : n}</li>`;
  });
  const pairs = [];
  for (const [cname, comp] of Object.entries(front.components ?? {})) {
    if (!comp || typeof comp !== 'object') continue;
    // 「{colors.…}」の参照だけの値を、指す先の色の値に置き換える。
    const ref = (v) => { const m = String(v ?? '').match(/^\{colors\.([^}]+)\}$/); return m ? flatColors[m[1]] : v; };
    const fg = ref(comp.textColor);
    const bg = ref(comp.backgroundColor);
    if (isHex(fg) && isHex(bg)) pairs.push(`<li>${esc(cname)}: 文字 <code>${esc(fg)}</code> と背景 <code>${esc(bg)}</code> の色の比 ${contrast(fg, bg).toFixed(2)}:1</li>`);
  }
  add('ch-colors', '色', `<ul class="tokens">${colorRows.join('') || '<li>colors のトークンがない</li>'}</ul><h3>文字の色と背景の色の組の色の比</h3><ul>${pairs.join('') || '<li>組がない</li>'}</ul>`);

  // 3 文字
  const typo = Object.entries(front.typography ?? {}).filter(([, t]) => t && typeof t === 'object').map(([name, t]) => {
    const style = [['font-family', t.fontFamily], ['font-size', t.fontSize], ['font-weight', t.fontWeight], ['line-height', t.lineHeight]].filter(([, v]) => v !== undefined).map(([k, v]) => `${k}:${safeCss(v)}`).join(';');
    return `<li data-token="typography.${esc(name)}"><b>${esc(name)}</b> <code>${esc(JSON.stringify(t))}</code><p style="${esc(style)}">${SAMPLE_TEXT}</p></li>`;
  });
  add('ch-typography', '文字', `<ul class="tokens">${typo.join('') || '<li>typography のトークンがない</li>'}</ul>`);

  // 4 余白、角、影、動き
  const sp = flatten(front.spacing).map(([n, v]) => `<li data-token="spacing.${esc(n)}"><b>${esc(n)}</b> <code>${esc(v)}</code><div class="bar" style="width:${/^\d+(\.\d+)?(px|rem|em)$/.test(String(v)) ? esc(v) : '4px'}"></div></li>`);
  const rd = flatten(front.rounded).map(([n, v]) => `<li data-token="rounded.${esc(n)}"><b>${esc(n)}</b> <code>${esc(v)}</code><div class="box" style="border-radius:${esc(safeCss(v))}"></div></li>`);
  const el = flatten(front.elevation).map(([n, v]) => `<li data-token="elevation.${esc(n)}"><b>${esc(n)}</b> <code>${esc(v)}</code><div class="box" style="box-shadow:${esc(safeCss(v))}"></div></li>`);
  const mo = flatten(front.motion).map(([n, v]) => `<tr data-token="motion.${esc(n)}"><th>${esc(n)}</th><td><code>${esc(v)}</code></td></tr>`);
  add('ch-spacing', '余白、角、影、動き', `<h3>余白</h3><ul class="tokens">${sp.join('') || '<li>なし</li>'}</ul><h3>角</h3><ul class="tokens">${rd.join('') || '<li>なし</li>'}</ul><h3>影</h3><ul class="tokens">${el.join('') || '<li>なし</li>'}</ul><h3>動き</h3>${mo.length ? `<table><tr><th>名前</th><th>値</th></tr>${mo.join('')}</table>` : '<p>なし</p>'}`);

  // 5 値を入れていない項目
  const { 省いたを読む } = judgeHtml({ 省いた型: Array.isArray(front.omitted) ? 'array' : typeof front.omitted });
  const omitted = (省いたを読む ? front.omitted : []).map((o) => (o && typeof o === 'object' ? `${o.section ?? ''}: ${o.reason ?? '理由なし'}` : String(o)));
  // NUL を含む名前は、色の使いみちのどれにも当たらない。SQL の字は NUL で切れるので、渡さない
  const names = (list) => list.filter((n) => typeof n === 'string' && !n.includes('\0'));
  const missing = judgeHtml({ 色の使いみち: COLOR_ROLES, 色の名前: names(Object.keys(flatColors).filter((k) => flatColors[k] !== undefined)), 決定のトークン: names(decisionValues.map((d) => d.token)) }).足りない色;
  add('ch-omitted', '値を入れていない項目', `<ul>${omitted.map((o) => `<li><span class="mark">保留</span> DESIGN.md の omitted: ${esc(o)}</li>`).join('')}${missing.map(([role, token]) => `<li><span class="mark">保留</span> 決定の記録にない値の使いみち: ${esc(role)}(${esc(token)})</li>`).join('')}</ul>${omitted.length + missing.length === 0 ? '<p>なし</p>' : ''}`);

  // 6 部品
  const parts = decisions?.parts ?? [];
  const invParts = inventory['部品'] ?? [];
  const classInfo = inventory['クラス'] ?? {};
  const bound = new Map(rules.map((r) => [r.id, bindRule(r, parts)]));
  let samples = 0;
  const holds = [];
  if (parts.length === 0) add('ch-parts', '部品', '<p>決定の記録がない</p>');
  for (const p of parts) {
    const ruleList = rules.filter((r) => bound.get(r.id)?.part === p);
    const found = p.builds.map((b) => {
      const pb = parseBuild(b.build);
      // 同じ部品は、タグ、種類の属性(type 属性の値。ないときは null)、クラスの組が同じ部品とする。
      const kind = pb.attrs.find((a) => a.name === 'type')?.value ?? null;
      const matches = invParts.filter((c) => String(c['タグ']).toLowerCase() === pb.tag && (c['種類の属性'] ?? null) === kind && (c['クラス'] ?? []).length === pb.classes.length && pb.classes.every((x) => (c['クラス'] ?? []).includes(x)));
      const occs = matches.flatMap((c) => c['出現'] ?? []);
      const places = occs.slice(0, 3).map(where).join('、') || 'なし';
      const ruleNos = rules.filter((r) => { const x = bound.get(r.id); return x?.part === p && (x.build === null || x.build === b.build); }).map((r) => r.id).join('、') || 'なし';
      // 見本の要素を、引用から取り出せるだけ取り出す。保留にするかは SQL が決める
      let sample = null;
      let loose = false;
      if (b.kind !== '使わない') {
        for (const o of occs) { sample = extractElement(String(o['引用'] ?? ''), b.build); if (sample) break; }
        if (!sample) loose = pb.attrs.length > 0 && occs.some((o) => extractElement(String(o['引用'] ?? ''), [pb.tag, ...pb.classes].join('.')));
      }
      const 事実 = { 件数: matches.length, 定義: pb.classes.map((x) => classInfo[x]?.['定義がある'] ?? null), 使わない: b.kind === '使わない', 取れた: Boolean(sample), 属性の数: pb.attrs.length, 条件なしで取れた: loose };
      return { b, places, ruleNos, sample, 事実 };
    });
    const reasons = judgeHtml({ 作り: found.map((x) => x.事実) }).保留の理由;
    const figures = found.map(({ b, places, ruleNos, sample }, i) => {
      const reason = reasons[i];
      const cap = `<figcaption>作り: <code>${esc(b.build)}</code> / ${esc(b.kind)}<br>使う場所の例: ${placesHtml(places)}<br>当てる DESIGN.md の規則: ${esc(ruleNos)}</figcaption>`;
      const id = `${p.id}|${b.build}`;
      // 使わない作りは、見本を描かず、「使わない」と書いて並べる。
      if (b.kind === '使わない') return `<figure data-build-id="${esc(id)}" data-kind="使わない" data-state="使わない"><div class="hold"><span class="mark">使わない</span> 決定の記録で使わないと決めた作りなので、見本を描かない</div>${cap}</figure>`;
      if (reason) {
        holds.push({ build: b.build, reason, places });
        return `<figure data-build-id="${esc(id)}" data-kind="${esc(b.kind)}" data-state="保留"><div class="hold"><span class="mark">保留</span> ${esc(reason)}</div>${cap}</figure>`;
      }
      samples++;
      removed += sample.removed;
      const doc = `<!doctype html><html><head><meta charset="utf-8"><style>${cssText}</style></head><body style="margin:12px">${sample.html}</body></html>`;
      return `<figure data-build-id="${esc(id)}" data-kind="${esc(b.kind)}" data-state="見本"><iframe sandbox title="${esc(b.build)}" srcdoc="${esc(doc)}"></iframe>${cap}</figure>`;
    });
    add(`part-${p.id}`, `部品 ${p.tag} ${p.group}(${p.id})`, `<div>根拠: ${evidenceHtml(p.evidence)}</div><h3>この部品に当てる規則</h3><ul>${ruleList.map((r) => `<li data-rule-id="${esc(r.id)}">${esc(r.id)}: ${esc(r.text)}</li>`).join('') || '<li>なし</li>'}</ul>${figures.join('')}`, '部品');
  }

  // 7 部品に結び付かない規則
  const unbound = rules.filter((r) => !bound.get(r.id));
  add('ch-unbound', '部品に結び付かない規則', `<ul>${unbound.map((r) => `<li data-rule-id="${esc(r.id)}">${esc(r.id)}: ${esc(r.text)}</li>`).join('') || '<li>なし</li>'}</ul>`);

  // 8 保留の部品
  add('ch-hold', '保留の部品', `<ul>${holds.map((h) => `<li><code>${esc(h.build)}</code> 理由: ${esc(h.reason)} / 使う場所: ${placesHtml(h.places)}</li>`).join('') || '<li>なし</li>'}</ul>`);

  const nav = [];
  let lastGroup = null;
  for (const m of menu) {
    if (m.group && m.group !== lastGroup) nav.push(`<div class="group">${esc(m.group)}</div>`);
    lastGroup = m.group ?? null;
    nav.push(`<button type="button" data-target="${m.id}">${esc(m.title)}</button>`);
  }
  const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(front.name ?? 'デザインシステム')} デザインシステム</title>
<style>
${SKILL_OUTPUT_CSS}
/* このスキルが持つ CSS は並びだけ。色、文字の大きさ、角、余白は var(--so-…) */
body{display:flex;min-height:100vh}
nav{width:240px;flex:none;position:sticky;top:0;align-self:flex-start;max-height:100vh;overflow-y:auto;box-sizing:border-box;border-right:1px solid var(--so-line);padding:var(--so-space-md);background:var(--so-surface)}
nav button{display:block;width:100%;text-align:left;min-height:44px;margin:var(--so-space-2xs) 0;padding:0 var(--so-space-md);border:0;border-radius:var(--so-radius-sm);background:none;color:var(--so-fg);font:inherit;cursor:pointer}
nav button[aria-current="true"]{background:var(--so-accent-soft);color:var(--so-accent)}
nav .group{margin:var(--so-space-md) 0 var(--so-space-2xs);color:var(--so-sub)}
main{flex:1;padding:var(--so-space-lg) var(--so-space-2xl);min-width:0;overflow-wrap:anywhere}main>section[hidden]{display:none}.more>summary{cursor:pointer;font-size:var(--so-text-caption)}
dt{font-weight:600}
dd{margin:0 0 var(--so-space-sm)}
.so-table{width:100%}
ul.tokens{list-style:none;padding:0}ul.tokens li{margin:var(--so-space-md) 0}
.band{height:28px;outline:1px solid var(--so-line);outline-offset:-1px;border-radius:var(--so-radius-sm);margin-bottom:var(--so-space-xs)}.band.none{line-height:28px;text-align:center}
.bar{height:12px;background:var(--so-accent);margin-top:var(--so-space-xs)}.box{width:96px;height:56px;margin-top:var(--so-space-sm);outline:1px solid var(--so-line);outline-offset:-1px;background:var(--so-surface)}
.mark{color:var(--so-sub);background:var(--so-th)}
figure{margin:var(--so-space-lg) 0;padding:var(--so-space-sm) 0;border-top:1px solid var(--so-line-row)}iframe{width:100%;height:140px;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:#ffffff}.hold{padding:var(--so-space-md)}
@media (max-width:640px){body{display:block;padding-top:68px}nav{position:static;max-height:none;width:auto;border-right:0;border-bottom:1px solid var(--so-line)}}
</style>
<script>${SKILL_OUTPUT_THEME_JS}</script></head><body>
<nav aria-label="章">${nav.join('')}</nav>
<main>${screens.join('\n')}</main>
<script>
(function(){
var buttons=document.querySelectorAll('nav button[data-target]');
function show(id){
document.querySelectorAll('main > section').forEach(function(s){s.hidden=s.id!==id;});
buttons.forEach(function(b){b.setAttribute('aria-current',b.getAttribute('data-target')===id?'true':'false');});
}
buttons.forEach(function(b){b.addEventListener('click',function(){show(b.getAttribute('data-target'));});});
show('ch-screen');
window.addEventListener('message',function(e){if(e.data&&e.data.dsPart){show('part-'+e.data.dsPart);}});
var frame=document.querySelector('iframe.screen');
window.addEventListener('message',function(e){if(e.source===frame.contentWindow&&e.data&&e.data.dsHeight>0){frame.style.height=(e.data.dsHeight+frame.offsetHeight-frame.clientHeight)+'px';}});
document.querySelectorAll('[data-goto]').forEach(function(b){b.addEventListener('click',function(){show(b.getAttribute('data-goto'));});});
})();
</script>
</body></html>
`;
  return { html: skin(html).replace('__REMOVED__', String(removed)), samples, holds: holds.length, removed };
}

// 決まり/まとめ.sql/check-html.sql(step 6-3)に渡す事実。書いた HTML を信じず、入力から決め直した期待の材料(書くときと同じ関数で作る)と、埋めた script の構文の誤りを返す
export default ({ HTML, プロジェクト }) => {
  if (!HTML || !プロジェクト || !fs.existsSync(HTML)) return {};
  try {
    const project = path.resolve(プロジェクト);
    const { front, rules } = readDesign(fs.readFileSync(path.join(project, 'DESIGN.md'), 'utf8'));
    const { inventory, paths } = findInputs(project);
    const { values, parts, looks } = parseDecisions(fs.readFileSync(paths.決定の記録, 'utf8'), inventory);
    const slots = [...fs.readFileSync(SCREEN_FILE, 'utf8').matchAll(/\{\{(?:open:)?([a-z-]+)[|}]/g)].map((x) => x[1]);
    const tags = new Map(Object.values(ROLES).map((r) => [r.tag, partState(r.tag, parts, inventory, looks)]));
    // 期待は 決まり/まとめ.sql/check-html.sql がこの材料から組み立てる。ここは、HTML を描く行と共用の関数の結果を渡す
    return { 材料: {
      トークン: Object.fromEntries(['colors', 'typography', 'spacing', 'rounded', 'elevation', 'motion'].map((key) => [key, key === 'typography' ? Object.keys(front[key] ?? {}) : flatten(front[key]).map(([n]) => n)])),
      部品: parts.map((p) => ({ id: p.id, builds: p.builds.map((b) => ({ build: b.build, kind: b.kind })) })),
      規則: rules.map((r) => ({ id: r.id, section: r.section })),
      値: values.map((d) => ({ token: d.token, value: d.value, 字: String(d.value), 変数名: varName(d.token) })),
      使うトークン: TOKEN_USES.map(([t]) => t),
      使いみち: Object.entries(ROLES).map(([役, { tag }]) => ({ 役, tag, 名: TAG_NAMES[tag] })),
      状態: [...tags].map(([tag, s]) => ({ tag, 状態: s.state, 部品: s.part?.id ?? null, 作り: s.build?.build ?? null, クラス: s.build ? parseBuild(s.build.build).classes : [], 見た目: s.look?.use ?? null, 測った文: s.look ? measuredMarkText(s.look) : null, 決めた文: s.part && s.build ? decidedMarkText({ tag }, s.part, s.build) : null })),
      ひな形: slots,
      見た目のCSS: looksCss(looks),
      描けない部品: undrawnParts(parts, looks).map((p) => ({ tag: p.tag, group: p.group, id: p.id })),
      構文の誤り: [...fs.readFileSync(HTML, 'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].flatMap(([, code], i) => { try { vm.compileFunction(code); return []; } catch (e) { return [{ 番: i + 1, 文: String(e) }]; } }),
    } };
  } catch (e) {
    throw Object.assign(e, { 案内: e.reason ? [e.reason, e.next, 2] : [`HTML の確かめの期待を作れない(${String(e.message).split('\n')[0]})。`, 'プロジェクトのフォルダの DESIGN.md を確かめてから、もう一度実行する。', 2] });
  }
};

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  if (argv.length !== 3 || argv.some((a) => !a)) return stop(2, 'build-html.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-html.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<作った日時>" の形で、もう一度実行する。');
  try {
    const r = documentOf(path.resolve(argv[0]), argv[2]);
    const out = path.join(argv[1], HTML_NAME);
    try { fs.writeFileSync(out, r.html); } catch (e) { return stop(2, `${out} を書けない(${e.code ?? e.message})`, '結果のフォルダに書けるかを確かめてから、もう一度実行する。'); }
    process.stdout.write(JSON.stringify({ HTML: out.split(path.sep).join('/'), 見本の数: r.samples, 保留の数: r.holds, 消した数: r.removed }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof InputStop) return stop(e.終了 ?? 1, e.reason, e.next);
    if (e instanceof AssetError) return stop(2, e.reason, e.next);
    return stop(e?.終了 ?? 2, `build-html.mjs が思わぬ誤りで止まった(${String(e?.message ?? e).split('\n')[0]})`, e?.終了 ? e.next : '入力のファイルを確かめてから、もう一度実行する。');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
