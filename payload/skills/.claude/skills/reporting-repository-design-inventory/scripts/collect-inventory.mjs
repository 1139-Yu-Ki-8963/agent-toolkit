#!/usr/bin/env node
// 目的: step 3-1 で、プロジェクトの画面のファイルと文書から、見た目の値、CSS の変数、部品、クラス、組、外の読み込み、文書の候補、保留、部品のまとまりを、行と回数つきで集め、画面の見た目の現状調査結果.json を書く
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<開始日時 YYYY-MM-DDTHH:MM>" ["<部品の仕組みのタグ。名前の JSON の配列>" ["<開発標準の文書のパス。ないときは空文字>"]]
// 読むもの: project-files.mjs が決める画面のファイル、文書、css、設定ファイル
// 書くもの: <結果のフォルダ>/画面の見た目の現状調査結果.json。標準出力に {"画面のファイルの数", "部品の総数", "文書の候補の総数", "保留の数", "拾うタグ", "部品の仕組みのタグを読み取れない理由"(文書を読めたか、文書がないときは null)} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は画面のファイルが 0 件。2 は呼び出しの誤りか、読めないか書けない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, findCss, CSS_EXTS } from './project-files.mjs';
import { parseCss } from './parse-css.mjs';
import { CATEGORIES, classifyDeclaration, colorsIn, hasForeignUnit } from './classify-values.mjs';
import { classesFrom, lineAt, parseMarkup, skipBraces, JS_EXTS } from './parse-markup.mjs';
import { isTagName, readDocument } from './read-component-tags.mjs';

export const JSON_NAME = '画面の見た目の現状調査結果.json';
export const UNDEFINED_KIND = '定義がリポジトリにないクラス';
export const UNDECIDED_KIND = '同じ部品かが決まらない組';
export const UNIT_KIND = '形にない単位の値';
const LENGTH_CATEGORIES = ['文字の大きさ', '字間', '余白', '角の丸み', '影'];
const MAX_BYTES = 2 * 1024 * 1024;
// クラスがなくても部品として数える要素。
const NATIVE_PARTS = new Set(['button', 'input', 'select', 'textarea', 'a', 'table', 'th', 'td', 'dialog', 'label', 'form', 'nav', 'img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const NOT_PARTS = new Set(['html', 'head', 'meta', 'link', 'script', 'style', 'title', 'base', 'noscript']);
const DOC_WORDS = ['デザイン', '色', '配色', '書体', 'フォント', '文字の大きさ', '余白', '角丸', '影', 'ボタン', '画面', '部品', 'design', 'color', 'font', 'spacing', 'button', 'style', 'ui'];
const UNITLESS = new Set(['font-weight', 'line-height', 'opacity', 'z-index', 'flex', 'flex-grow', 'flex-shrink', 'order', 'zoom']);

const sha64 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const slash = (p) => p.split(path.sep).join('/');

// UTF-8 でないファイルは、Shift_JIS として読む(日本語の古い画面のファイルのため)。
function decode(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('shift_jis').decode(buf); }
}

const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// JS のオブジェクトの「名前: 文字列か数」の組を、宣言にする。それ以外の値は dynamic に入れる。
function objectDeclarations(source) {
  const decls = [];
  let dynamic = false;
  const re = /(?:^|[,{])\s*(["']?)([A-Za-z-][\w-]*)\1\s*:\s*(?:"([^"]*)"|'([^']*)'|`([^`$]*)`|(-?\d+(?:\.\d+)?)(?=\s*(?:[,}]|$)))?/g;
  for (const m of source.matchAll(re)) {
    const prop = kebab(m[2]);
    const text = m[3] ?? m[4] ?? m[5];
    if (text !== undefined) decls.push({ prop, value: text, offset: m.index + m[0].indexOf(m[2]) });
    else if (m[6] !== undefined) decls.push({ prop, value: Number(m[6]) === 0 || UNITLESS.has(prop) ? m[6] : `${m[6]}px`, offset: m.index + m[0].indexOf(m[2]) });
    else dynamic = true;
  }
  if (/\.\.\./.test(source)) dynamic = true;
  return { decls, dynamic };
}

// 種類の属性として読む属性の名前。
const KIND_ATTRS = ['type', 'kind', 'variant'];

// mechanism は、人が教えた部品の仕組みのタグ。{ タグ: 名前の配列, 文書: 開発標準の文書のパスか空文字 }。
export function collect(project, startedAt, mechanism = { タグ: [], 文書: '' }) {
  const files = classify(project);
  if (files.画面.length === 0) return null;
  const docRead = mechanism.文書 ? readDocument(path.isAbsolute(mechanism.文書) ? mechanism.文書 : path.resolve(project, mechanism.文書)) : null;
  const taught = [...new Set([...(mechanism.タグ ?? []), ...(docRead?.読み取ったタグ ?? [])])];
  const hashes = new Map();
  const values = new Map(CATEGORIES.map((c) => [c, new Map()]));
  const variables = [];
  const variableUses = new Map();
  const parts = new Map();
  const classUse = new Map();
  const defined = new Set();
  const loads = [];
  const holds = new Map();

  const hold = (kind, what, file, line, quote, why, need) => {
    const key = `${kind}\n${what}`;
    const h = holds.get(key);
    if (h) h.回数++;
    else holds.set(key, { 種類: kind, 何が: what, ファイル: file, 行: line, 引用: quote, なぜ: why, 人が渡すもの: need, 回数: 1 });
  };
  const read = (rel) => {
    const full = path.join(project, rel);
    if (fs.statSync(full).size > MAX_BYTES) {
      hold('読めないファイル', rel, rel, 0, '', '2 MB を超える', 'ファイルの中の見た目の値と部品');
      return null;
    }
    const buf = fs.readFileSync(full);
    if (buf.includes(0)) {
      hold('読めないファイル', rel, rel, 0, '', 'バイトの 0 を持つので、文として読めない', 'ファイルの中の見た目の値と部品');
      return null;
    }
    hashes.set(rel, sha64(buf));
    return decode(buf);
  };
  const addValue = (category, value, notation, occurrence) => {
    const map = values.get(category);
    const key = `${value}\n${notation}`;
    if (!map.has(key)) map.set(key, { 値: value, 書き方: notation, 回数: 0, 出現: [] });
    const e = map.get(key);
    e.回数++;
    e.出現.push(occurrence);
  };
  const addDeclaration = (file, lines, d) => {
    const quote = (lines[d.行 - 1] ?? '').trim();
    for (const m of String(d.値).matchAll(/var\(\s*(--[\w-]+)/g)) variableUses.set(m[1], (variableUses.get(m[1]) ?? 0) + 1);
    if (/^(--|\$|@)/.test(d.プロパティ)) variables.push({ 名前: d.プロパティ, 値: d.値, ファイル: file, 行: d.行, 引用: quote, セレクタ: d.セレクタ });
    for (const v of classifyDeclaration(d.プロパティ, d.値)) addValue(v.分類, v.値, v.書き方, { ファイル: file, 行: d.行, 引用: quote, プロパティ: d.プロパティ, セレクタ: d.セレクタ });
  };
  const addCss = (file, lines, css, options) => {
    const r = parseCss(css, options);
    for (const c of r.クラス) defined.add(c);
    for (const d of r.宣言) addDeclaration(file, lines, d);
    for (const l of r.読み込み) loads.push({ 種類: 'stylesheet', 先: l.先, ファイル: file, 行: l.行, 引用: (lines[l.行 - 1] ?? '').trim() });
    for (const a of r.適用) hold('クラス名の中の値', `@apply ${a.値}`, file, a.行, (lines[a.行 - 1] ?? '').trim(), '値がクラス名の中にあり、css の宣言にない', 'クラス名が指す値の定義');
  };

  const screen = [];
  for (const rel of files.画面) {
    const text = read(rel);
    if (text === null) continue;
    screen.push(rel);
    const ext = path.extname(rel).toLowerCase();
    const lines = text.split(/\r?\n/);
    if (CSS_EXTS.has(ext)) {
      if (ext === '.sass') hold('読めないファイル', rel, rel, 0, '', '字下げで書く sass は、宣言に分けられない', 'ファイルの中の見た目の値');
      else addCss(rel, lines, text, { lineComments: ext !== '.css' });
      continue;
    }
    const markup = parseMarkup(text, ext, taught);
    const body = markup.本文;
    for (const s of markup.style) addCss(rel, lines, s.css, { firstLine: s.行, lineComments: s.lineComments });
    for (const l of markup.読み込み) loads.push({ 種類: l.種類, 先: l.先, ファイル: rel, 行: l.行, 引用: l.引用 });
    const handled = [];
    for (const el of markup.要素) {
      const { classes, dynamic } = classesFrom(el, ext);
      const quoteLine = (lines[el.行 - 1] ?? '').trim();
      for (const d of dynamic) hold('組み立てるクラス', d, rel, el.行, quoteLine, 'クラスを実行のときに組み立てるので、ファイルを読むだけでは名前が決まらない', '実行のときに付くクラスの一覧');
      for (const c of classes) {
        if (!classUse.has(c)) classUse.set(c, { 回数: 0, files: new Set(), first: { ファイル: rel, 行: el.行, 引用: quoteLine } });
        const u = classUse.get(c);
        u.回数++;
        u.files.add(rel);
        if (c.includes('[') && c.includes(']')) hold('クラス名の中の値', c, rel, el.行, quoteLine, '値がクラス名の中にあり、css の宣言にない', 'クラス名が指す値の定義');
      }
      // クラスを組み立てるだけの要素は、作りが決まらないので、部品に数えない(保留に出ている)。
      if (!NOT_PARTS.has(el.tag) && (classes.length > 0 || (dynamic.length === 0 && (NATIVE_PARTS.has(el.tag) || el.component || el.仕組み)))) {
        // 教えられた部品の仕組みのタグは、種類の属性(type など)も作りの違いとして数える。
        const kinds = {};
        if (el.仕組み) {
          for (const a of el.attrs) {
            const name = a.name.toLowerCase();
            if (!KIND_ATTRS.includes(name)) continue;
            if (a.kind === 'string' && !/<%|<\?|\{\{|\{%|\$\{|#\{/.test(a.value)) kinds[name] = a.value.trim();
            else hold('組み立てる種類の属性', `${a.name}="${a.value.trim()}"`, rel, el.行, quoteLine, '種類の属性の値を実行のときに組み立てるので、ファイルを読むだけでは値が決まらない', '実行のときに付く種類の属性の値');
          }
        }
        const key = el.仕組み ? `${el.tag}\n${JSON.stringify(kinds)}\n${classes.join(' ')}` : `${el.tag}\n${classes.join(' ')}`;
        if (!parts.has(key)) parts.set(key, { タグ: el.tag, クラス: classes, 回数: 0, 出現: [], ...(el.仕組み ? { 仕組みのタグ: true, 種類の属性: kinds } : {}) });
        const p = parts.get(key);
        p.回数++;
        p.出現.push({ ファイル: rel, 行: el.行, 引用: el.引用 });
      }
      const selector = [el.tag, ...classes].join('.');
      for (const a of el.attrs) {
        const name = a.name.toLowerCase();
        if (name === 'style' && a.kind === 'string') {
          const clean = a.value.replace(/<%[\s\S]*?%>|<\?[\s\S]*?\?>|\{\{[\s\S]*?\}\}/g, '');
          if (clean !== a.value) hold('組み立てる style', a.value.trim(), rel, el.行, quoteLine, 'style の値を実行のときに組み立てる', '実行のときに当たる値');
          for (const d of parseCss(a.value, { firstLine: lineAt(text, a.at), selector }).宣言) if (!/<%|<\?|\{\{/.test(d.値)) addDeclaration(rel, lines, d);
          handled.push([a.at, a.at + a.value.length]);
        } else if ((name === 'style' && a.kind === 'expr') || name === ':style') {
          const { decls, dynamic: unknown } = objectDeclarations(a.value);
          for (const d of decls) addDeclaration(rel, lines, { プロパティ: d.prop, 値: d.value, 行: lineAt(text, a.at + d.offset), セレクタ: selector });
          if (unknown || decls.length === 0) hold('組み立てる style', a.value.trim(), rel, el.行, quoteLine, 'style の値を実行のときに組み立てる', '実行のときに当たる値');
          handled.push([a.at, a.at + a.value.length]);
        } else if (['fill', 'stroke', 'color', 'bgcolor', 'stop-color'].includes(name) && a.kind === 'string') {
          for (const c of colorsIn('color', a.value)) addValue('色', c.値, c.書き方, { ファイル: rel, 行: el.行, 引用: quoteLine, プロパティ: name, セレクタ: selector });
          handled.push([a.at, a.at + a.value.length]);
        }
      }
    }
    // styled.x`…` と css`…` の中は CSS として読む。
    for (const m of body.matchAll(/(?<![\w$])(?:styled(?:\.\w+|\([^()]*\))(?:\.attrs\([^()]*\))?|css|createGlobalStyle|keyframes)\s*(?:<[^<>`]*>)?\s*`([^`]*)`/g)) {
      const at = m.index + m[0].length - 1 - m[1].length;
      addCss(rel, lines, m[1].replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, (x) => x.replace(/[^\n]/g, ' ')), { firstLine: lineAt(text, at), selector: '&' });
      handled.push([at, at + m[1].length]);
    }
    // それ以外の JS の中の色は、どこに当たるかが決まらないので、保留にする。
    const scripts = JS_EXTS.has(ext) ? [[0, body]] : [...body.matchAll(/(<script\b[^<>]*>)([\s\S]*?)<\/script\s*>/gi)].map((m) => [m.index + m[1].length, m[2]]);
    for (const [offset, source] of scripts) {
      for (const m of source.matchAll(/(["'`])(#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?)\([^)"'`\n]*\))\1/g)) {
        const at = offset + m.index;
        if (handled.some(([a, b]) => at >= a && at < b) || colorsIn('color', m[2]).length === 0) continue;
        const n = lineAt(text, at);
        hold('JS の中の値', m[2], rel, n, (lines[n - 1] ?? '').trim(), 'JS の中の文字列で、当たるプロパティが決まらない', 'その値を使う場所と役割');
      }
    }
    // style={…} でない JS の style のオブジェクトは、プロパティと値が同じ行にあっても、当たる要素が決まらない。
    if (JS_EXTS.has(ext)) {
      for (const m of body.matchAll(/(?:StyleSheet\.create|makeStyles|createTheme)\s*\(/g)) {
        const brace = body.indexOf('{', m.index);
        if (brace === -1) continue;
        const n = lineAt(text, m.index);
        hold('JS の中の値', `${rel} の style のオブジェクト`, rel, n, body.slice(brace, Math.min(skipBraces(body, brace), brace + 200)).trim(), 'JS のオブジェクトで見た目を決めている', 'オブジェクトの中の値');
      }
    }
  }

  // 画面のファイルに入れない css も、クラスの定義があるかを調べるために読む。
  for (const rel of files.css) {
    if (screen.includes(rel) || /\.sass$/i.test(rel)) continue;
    const full = path.join(project, rel);
    if (fs.statSync(full).size > 4 * MAX_BYTES) continue;
    for (const c of parseCss(decode(fs.readFileSync(full)), { lineComments: !/\.css$/i.test(rel) }).クラス) defined.add(c);
  }
  for (const rel of files.設定) {
    if (read(rel) !== null) hold('値を決める設定ファイル', rel, rel, 1, '', '設定ファイルの値は、画面の宣言として読まない', '設定ファイルの中の値の正本かどうか');
  }

  const documents = [];
  for (const rel of files.文書) {
    const full = path.join(project, rel);
    if (fs.statSync(full).size > MAX_BYTES) continue;
    const text = decode(fs.readFileSync(full));
    const found = DOC_WORDS.filter((w) => (/^[a-z]+$/.test(w) ? new RegExp(`(?<![A-Za-z])${w}s?(?![A-Za-z])`, 'i').test(text) : text.includes(w)));
    if (found.length === 0) continue;
    hashes.set(rel, sha64(fs.readFileSync(full)));
    documents.push({ パス: rel, 行数: text.split(/\r?\n/).length, 一致した語: found });
  }

  for (const l of loads) {
    const hit = findCss(project, l.ファイル, l.先);
    l.リポジトリの中 = hit !== null;
    if (hit) {
      const rel = slash(path.relative(project, hit));
      if (l.種類 === 'stylesheet' && !hashes.has(rel)) hashes.set(rel, sha64(fs.readFileSync(hit)));
    } else if (l.種類 === 'stylesheet') {
      hold('中を読んでいない外の読み込み', l.先, l.ファイル, l.行, l.引用, '読み込みの先がリポジトリの中にない', 'その css が決める値とクラス');
    }
  }

  const classes = {};
  const undefinedClasses = [];
  for (const [name, u] of [...classUse].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    classes[name] = { 回数: u.回数, ファイルの数: u.files.size, 定義がある: defined.has(name) };
    if (!defined.has(name)) {
      undefinedClasses.push(name);
      hold(UNDEFINED_KIND, name, u.first.ファイル, u.first.行, u.first.引用, 'このクラスを定義する css がリポジトリの中にない', 'クラスの定義');
      holds.get(`${UNDEFINED_KIND}\n${name}`).回数 = u.回数;
    }
  }

  const partList = [...parts.values()].map((p, i) => ({ id: `C${String(i + 1).padStart(3, '0')}`, ...p }));
  const groups = new Map();
  for (const p of partList) {
    if (!groups.has(p.タグ)) groups.set(p.タグ, []);
    groups.get(p.タグ).push(p);
  }
  // 組は、同じタグで、クラスの半分以上が重なる部品の 2 つと、教えられた部品の仕組みのタグが同じ部品の 2 つ。
  const pairs = [];
  for (const list of groups.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        const shared = a.クラス.filter((c) => b.クラス.includes(c));
        // 教えられた部品の仕組みのタグは、種類の属性かクラスが違っても、同じタグなら同じ部品の変種とする。
        if (a.仕組みのタグ && b.仕組みのタグ) {
          pairs.push({ id: `P${String(pairs.length + 1).padStart(3, '0')}`, 部品: [a.id, b.id], 重なり: shared, 答え: 'はい', 理由: '教えられた部品の仕組みのタグが同じで、種類の属性かクラスだけが違う' });
          continue;
        }
        if (shared.length === 0 || shared.length * 2 < new Set([...a.クラス, ...b.クラス]).size) continue;
        const subset = shared.length === Math.min(a.クラス.length, b.クラス.length);
        pairs.push({ id: `P${String(pairs.length + 1).padStart(3, '0')}`, 部品: [a.id, b.id], 重なり: shared, 答え: subset ? 'はい' : '決まらない', 理由: subset ? '一方のクラスを、もう一方がすべて持つ' : '一部のクラスだけが同じ' });
        if (!subset) {
          const first = a.出現[0];
          hold(UNDECIDED_KIND, `${[a.タグ, ...a.クラス].join('.')} と ${[b.タグ, ...b.クラス].join('.')}`, first.ファイル, first.行, first.引用, '一部のクラスだけが同じで、同じ部品の変種かが決まらない', '同じ部品としてまとめるか、別の部品とするかの決定');
        }
      }
    }
  }

  // まとまりは、答えが「はい」の組でつながる部品の集まり。id は回数の多い順に振る。
  const root = new Map(partList.map((p) => [p.id, p.id]));
  const find = (id) => (root.get(id) === id ? id : find(root.get(id)));
  for (const p of pairs) if (p.答え === 'はい') root.set(find(p.部品[1]), find(p.部品[0]));
  const connected = new Map();
  for (const p of partList) {
    const key = find(p.id);
    if (!connected.has(key)) connected.set(key, []);
    connected.get(key).push(p);
  }
  const groupList = [...connected.values()].map((list) => ({ タグ: list[0].タグ, 回数: list.reduce((n, p) => n + p.回数, 0), 変種: list.map((p) => p.id) }))
    .sort((a, b) => b.回数 - a.回数)
    .map((g, i) => ({ id: `G${String(i + 1).padStart(3, '0')}`, ...g }));

  // DESIGN.md の形が認める単位でない長さを持つ値は、値の一覧に残したまま、値ごとに 1 件の保留にする。
  const foreign = new Map();
  for (const category of LENGTH_CATEGORIES) {
    for (const e of values.get(category).values()) {
      if (!hasForeignUnit(e.値)) continue;
      const f = foreign.get(e.値) ?? { 回数: 0, first: e.出現[0] };
      const o = e.出現[0];
      if (o.ファイル < f.first.ファイル || (o.ファイル === f.first.ファイル && o.行 < f.first.行)) f.first = o;
      f.回数 += e.回数;
      foreign.set(e.値, f);
    }
  }
  for (const [value, f] of foreign) {
    hold(UNIT_KIND, value, f.first.ファイル, f.first.行, f.first.引用, 'DESIGN.md の形が認める単位(px、em、rem)でない', 'px、em、rem で書いた値か、この値を DESIGN.md に入れないという決定');
    holds.get(`${UNIT_KIND}\n${value}`).回数 = f.回数;
  }

  // 開発標準の文書から部品の仕組みのタグの名前を読み取れないときは、保留に出し、タグを拾わずに続ける。
  if (docRead?.読み取れない理由) hold('部品の仕組みのタグを読み取れない文書', docRead.パス, docRead.パス, 0, '', docRead.読み取れない理由, '部品の仕組みのタグの名前');

  const valueLists = Object.fromEntries(CATEGORIES.map((c) => [c, [...values.get(c).values()].sort((a, b) => b.回数 - a.回数 || (a.値 < b.値 ? -1 : 1))]));
  return {
    調べた範囲: {
      プロジェクトのフォルダ: slash(project),
      開始日時: startedAt,
      外したフォルダ: files.外したフォルダ,
      画面のファイルだけ外したフォルダ: files.画面だけ外したフォルダ,
      画面のファイルの数: screen.length,
      部品の総数: partList.length,
      文書の候補の総数: documents.length,
      ファイル: [...hashes].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([p, sum]) => ({ パス: p, sha256: sum })),
    },
    値: valueLists,
    CSS変数: variables.map((v) => ({ ...v, 使った回数: variableUses.get(v.名前) ?? 0 })),
    部品: partList,
    クラス: classes,
    組: pairs,
    外部: { 読み込み: loads, 定義のないクラス: undefinedClasses },
    文書の候補: documents,
    保留: [...holds.values()],
    部品のまとまり: groupList,
    部品の仕組みのタグ: {
      教えられたタグ: [...new Set(mechanism.タグ ?? [])],
      文書: docRead ? { パス: slash(path.relative(project, docRead.パス)).startsWith('..') ? slash(docRead.パス) : slash(path.relative(project, docRead.パス)), 読み取ったタグ: docRead.読み取ったタグ, 読み取れない理由: docRead.読み取れない理由 } : null,
      拾うタグ: taught,
    },
  };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length < 3 || argv.length > 5 || argv.slice(0, 3).some((a) => !a)) return stop(2, 'collect-inventory.mjs の引数が 3 つから 5 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/collect-inventory.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<開始日時>" "<部品の仕組みのタグ>" "<開発標準の文書>" の形で、もう一度実行する。');
  const [project, results, startedAt, tagsText = '', document = ''] = argv;
  let tags;
  try { tags = tagsText.trim().startsWith('[') ? JSON.parse(tagsText) : tagsText.split(/[,、\s]+/).filter(Boolean); } catch { return stop(2, `部品の仕組みのタグ ${tagsText} を読めない。`, '名前の JSON の配列(例: ["x-button"])で、もう一度実行する。'); }
  try {
    const inv = collect(path.resolve(project), startedAt, { タグ: tags.filter((t) => isTagName(String(t))).map(String), 文書: document });
    if (!inv) return stop(1, `${project} に画面のファイルがない。`, '画面のファイルがあるプロジェクトのフォルダの絶対パスを依頼の文に書いて、もう一度依頼する。');
    fs.writeFileSync(path.join(results, JSON_NAME), JSON.stringify(inv, null, 2) + '\n');
    process.stdout.write(JSON.stringify({ 画面のファイルの数: inv.調べた範囲.画面のファイルの数, 部品の総数: inv.部品.length, 文書の候補の総数: inv.文書の候補.length, 保留の数: inv.保留.length, 拾うタグ: inv.部品の仕組みのタグ.拾うタグ, 部品の仕組みのタグを読み取れない理由: inv.部品の仕組みのタグ.文書?.読み取れない理由 ?? null }) + '\n');
    return 0;
  } catch (e) {
    return stop(2, `collect-inventory.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, 'プロジェクトと結果のフォルダの権限を確かめてから、もう一度依頼する。');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
