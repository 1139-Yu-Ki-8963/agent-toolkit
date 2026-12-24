#!/usr/bin/env node
// 目的: build-html.mjs が使う部品として、全プロジェクトで同じ固定の見本の画面(assets/見本の画面.html)の部品の使いみちを、決定の記録の値の決定(色、文字、余白、角、影)と、部品の決定の基本の作りで描く。部品と見本の画面の部品の対応は、タグと部品の使いみちの固定の表(ROLES)で決める。決めていない値と部品は、中立の見た目で描いてその部品の上か横に「決めていない」の点線の囲みを置き、外の仕組みの CSS でしか見た目が決まらない部品(定義がリポジトリにないクラスだけの作りと、部品の仕組みのタグ)はの上か横に「見た目は外の仕組みの CSS で決まる」の点線の囲みを置く。決めた部品も、同じタグの最初の要素の横に「決めた」の実線の囲みを置き、見本の画面の部品の使いみちに当たらない決めた部品は、undrawnParts が挙げる。決定の記録の項目「画面に出た部品の見た目」を持つ部品の使いみち(標準のタグ)は、その見た目の 10 の欄の値で描き(looksCss。要素に data-ds-look を付ける)、印を「決めた(画面で測った): <部品の使いみち>」にし、独自のタグの部品の決定も、その使いみちの見本の部品に当てはめて、描けない部品に挙げない。決めていない部品のすべての要素には data-undecided、外の仕組みの CSS で決まる部品のすべての要素には data-external-style の属性を、部品の名前を値にして付ける
// 引数: なし(部品。実行しない)
// 読むもの: スキルの assets/見本の画面.html。部品の sample-parts.mjs が、assets/標準のタグの名前.json と assets/画面のファイルの書き方.json を、references/ の同じ名前の形のファイル(標準のタグの名前.schema.json、画面のファイルの書き方.schema.json)で確かめてから読む
// 書くもの: なし
// 終了コード: なし
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBuild } from './sample-parts.mjs';
import { compareGroups, LOOK_FIELDS } from './read-decisions.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCREEN_FILE = path.join(HERE, '..', 'assets', '見本の画面.html');
export const MARK_UNDECIDED = '決めていない';
export const MARK_EXTERNAL = '見た目は外の仕組みの CSS で決まる';
export const MARK_DECIDED = '決めた';
// 決定の記録の項目「画面に出た部品の見た目」を持つ部品の使いみちの状態。見た目は、その決定の見た目の 10 の欄で描く。
export const MARK_MEASURED = '決めた(画面で測った)';
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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

// 画面に出た見た目の印に書く文。
export const measuredMarkText = (look) => `${MARK_MEASURED}: ${look.use}`;

// 画面に出た見た目の決定の値を、描く部品の CSS にする。:where の中立の見た目とプロジェクトの CSS より優先するよう、属性を 2 つ持つセレクタにする。値に入れられない文字は除く。
const lookValue = (v) => String(v).replace(/[;{}<>\\"]/g, '');
export function looksCss(looks = []) {
  const props = { 背景の色: 'background-color', 文字の色: 'color', 書体: 'font-family', 文字の大きさ: 'font-size', 文字の太さ: 'font-weight', 行の高さ: 'line-height', 内側の余白: 'padding', 外側の余白: 'margin', 枠線: 'border', 角の丸み: 'border-radius' };
  return looks.map((l) => `[data-ds-look="${l.use}"][data-ds-role]{${LOOK_FIELDS.map((k) => `${props[k]}:${lookValue(l.look[k])}`).join(';')}}`).join('\n');
}

// 部品の「決めた」の印に書く文。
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
    if (!spec) throw new Error(`見本の画面のひな形の部品の使いみち ${role} が、固定の表にない`);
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
  const html = template.replace(/\{\{(open:|close:)?([a-z-]+)(?:\|([^}]*))?\}\}/g, (all, kind, role, content = '') => {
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
