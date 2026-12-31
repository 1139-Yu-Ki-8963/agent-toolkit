#!/usr/bin/env node
// 目的: step 3-1 で、プロジェクトの画面のファイルと文書から、見た目の値(id つき)、CSS の変数、部品(種類の属性つき。HTML と SVG の標準のタグにないタグは、すべて部品の仕組みのタグとして)、クラス、組、外の読み込み、文書の候補、保留、部品のまとまり、値の使いみちごとの見つかり方(../共通/assets/値の使いみちの表.json で計算する)を、行と回数つきで集め、中身から作る番号を付けて画面の見た目の現状調査結果.json を書き、部品の候補になりうる場所の一覧を一時フォルダに書く。2 MB を超える画面のファイルと文書、クラスの定義だけを読む css のうち 8 MB を超えるものは、中を読まずに、保留の「読めないファイル」に入れる
// 引数: "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<開始日時 YYYY-MM-DDTHH:MM>" "<一時フォルダのパス>"
// 読むもの: project-files.mjs が決める画面のファイル、文書、css、設定ファイル、../共通/assets/値の使いみちの表.json と ../共通/references/値の使いみちの表.schema.json(usage-table.mjs 経由)、../共通/assets/標準のタグの名前.json と ../共通/references/標準のタグの名前.schema.json(parse-markup.mjs 経由)、../共通/references/画面の見た目の現状調査結果.schema.json(inventory-file.mjs 経由)、references/候補になりうる場所の一覧.schema.json、../共通/references/画面のファイルの書き方.schema.json と ../共通/assets/画面のファイルの書き方.json(project-files.mjs 経由。style を組み立てる属性の名前の形、CSS を書くタグ付きテンプレートの関数、見た目を決めるオブジェクトを受け取る関数、テンプレートの区切り)
// 書くもの: <結果のフォルダ>/画面の見た目の現状調査結果.json と <一時フォルダのパス>/候補になりうる場所の一覧.json(どちらも、書いた直後に、形のファイルで確かめる)。標準出力に {"画面のファイルの数", "部品の総数", "文書の候補の総数", "保留の数", "画面のファイル"(パスの配列)} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は画面のファイルが 0 件。2 は呼び出しの誤りか、読むファイルを読めないか形に合わないか、書けない
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anyOf, classify, escapeRegExp, findCss, CSS_EXTS, extsOf, NOTATION, pairsSource, TEMPLATE_PAIRS } from './project-files.mjs';
import { AssetError, once } from '../../共通/scripts/read-asset.mjs';
import { parseCss } from './parse-css.mjs';
import { CATEGORIES, classifyDeclaration, colorsIn, hasForeignUnit } from '../../共通/scripts/classify-values.mjs';
import { classesFrom, lineAt, parseMarkup, skipBraces, JS_EXTS, TEMPLATE_OPEN } from './parse-markup.mjs';
import { groupParts, UNDECIDED_KIND } from './group-parts.mjs';
import { addContentIds } from '../../共通/scripts/content-id.mjs';
import { judgeSync, runShape as checkShape } from '../../共通/scripts/shared/確かめる.mjs';
import { InventoryError, INVENTORY_NAME as JSON_NAME, writeInventory } from '../../共通/scripts/inventory-file.mjs';
import { buildFindings, FINDINGS_KEY } from '../../共通/scripts/usage-table.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PLACES_NAME = '候補になりうる場所の一覧.json';
// 部品の候補になりうる場所(見つけ方は 決まり/候補になりうる場所.sql)。texts は、画面のファイルのパスから文の行の配列への対応。スクリプトを書けるファイルは、設定の JSON の拡張子の分類のうち、スタイルのほかの 4 つ
const SCRIPT_EXTS = once(() => extsOf('マークアップ', '部品', 'スクリプト', 'テンプレート'));
export const findPlaces = (inv, texts, extra = []) => judgeSync({ rules: path.join(HERE, '決まり/候補になりうる場所.sql'), inputs: { 行: { 中身: [...texts].filter(([f]) => SCRIPT_EXTS().has(path.extname(f).toLowerCase())).flatMap(([f, lines]) => lines.map((t, i) => [f, i + 1, t])) }, 部品の行: { 中身: inv.部品.flatMap((p) => p.出現.map((o) => `${o.ファイル}:${o.行}`)) }, 種類の行: { 中身: extra } } }).出す物;
const PLACES_SCHEMA = path.join(HERE, '..', 'references', '候補になりうる場所の一覧.schema.json');
export const UNDEFINED_KIND = '定義がリポジトリにないクラス';
export { UNDECIDED_KIND };
export const SOURCE_SCRIPT = 'スクリプトが集めた';
export const UNIT_KIND = '形にない単位の値';
const LENGTH_CATEGORIES = ['文字の大きさ', '字間', '余白', '角の丸み', '影'];
// クラスがなくても部品として数える要素。部品の仕組みのタグも、クラスがなくても部品として数える。
const NATIVE_PARTS = new Set(['button', 'input', 'select', 'textarea', 'a', 'table', 'th', 'td', 'dialog', 'label', 'form', 'nav', 'img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const NOT_PARTS = new Set(['html', 'head', 'meta', 'link', 'script', 'style', 'title', 'base', 'noscript']);
const DOC_WORDS = ['デザイン', '色', '配色', '書体', 'フォント', '文字の大きさ', '余白', '角丸', '影', 'ボタン', '画面', '部品', 'design', 'color', 'font', 'spacing', 'button', 'style', 'ui'];
const UNITLESS = new Set(['font-weight', 'line-height', 'opacity', 'z-index', 'flex', 'flex-grow', 'flex-shrink', 'order', 'zoom']);
// style を組み立てる属性は、名前が設定の JSON の「style を組み立てる属性の名前の形」のどれかに合う属性。
const isStyleBuilder = once(() => anyOf(NOTATION()['style を組み立てる属性の名前の形'], 'i'));
// style の値の中の、テンプレートの区切り(設定の JSON)で囲んだ所と、その開き。
const TEMPLATE_IN_VALUE = once(() => new RegExp(pairsSource(TEMPLATE_PAIRS()), 'g'));
// 値の中の開きが 1 つでもあれば組み立てた値とするため、すべての区切りの開きを「|」でつなぐ。
const TEMPLATE_PAIR_OPEN = once(() => new RegExp(TEMPLATE_PAIRS().map(([o]) => escapeRegExp(o)).join('|')));
const namesSource = (names) => names.map(escapeRegExp).join('|');
// CSS を書くタグ付きテンプレート: 設定の JSON の関数の名前に、「.名前」か「(…)」と、「.attrs(…)」が付いてよい形。JS の名前なので、大文字と小文字を区別する。
const TAGGED_CSS = once(() => new RegExp(String.raw`(?<![\w$])(?:${namesSource(NOTATION()['CSS を書くタグ付きテンプレートの関数'])})(?:\.\w+|\([^()]*\))?(?:\.attrs\([^()]*\))?\s*(?:<[^<>` + '`' + String.raw`]*>)?\s*` + '`([^`]*)`', 'g'));
// 見た目を決めるオブジェクトを受け取る関数(設定の JSON)の呼び出し。前が「.」か名前の字のときは、ほかの名前の一部なので外す。
const STYLE_OBJECT_CALL = once(() => new RegExp(String.raw`(?<![\w$.])(?:${namesSource(NOTATION()['見た目を決めるオブジェクトを受け取る関数'])})\s*\(`, 'g'));

const sha64 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
// Windows でもパスの区切りを「/」にそろえるため、OS の区切りを置き換える。
// Ajv 一式を読めないときの文か(共通の 確かめる.mjs の loadAjv が決める文)
const noAjv = (line) => /Ajv を入れていない|Ajv 一式を読めない/.test(line ?? '');
const slash = (p) => p.split(path.sep).join('/');

// UTF-8 でないファイルは、Shift_JIS として読む(日本語の古い画面のファイルのため)。
function decode(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('shift_jis').decode(buf); }
}

// オブジェクトで書いた CSS のプロパティ(fontSize)を、css の書き方(font-size)にそろえる。
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// JS のオブジェクトの「名前: 文字列か数」の組を、宣言にする。それ以外の値は dynamic に入れる。
function objectDeclarations(source) {
  const decls = [];
  let dynamic = false;
  // 「名前: 値」の組を、前が文の頭か「,」か「{」の所だけで拾う(値の中の「:」を名前と読み違えないため)。値は、引用符の文字列か数だけを取る。
  const re = /(?:^|[,{])\s*(["']?)([A-Za-z-][\w-]*)\1\s*:\s*(?:"([^"]*)"|'([^']*)'|`([^`$]*)`|(-?\d+(?:\.\d+)?)(?=\s*(?:[,}]|$)))?/g;
  for (const m of source.matchAll(re)) {
    const prop = kebab(m[2]);
    const text = m[3] ?? m[4] ?? m[5];
    if (text !== undefined) decls.push({ prop, value: text, offset: m.index + m[0].indexOf(m[2]) });
    else if (m[6] !== undefined) decls.push({ prop, value: Number(m[6]) === 0 || UNITLESS.has(prop) ? m[6] : `${m[6]}px`, offset: m.index + m[0].indexOf(m[2]) });
    else dynamic = true;
  }
  // ... で展開した宣言は、値が実行のときに決まるので、組み立てる値として扱う。
  if (/\.\.\./.test(source)) dynamic = true;
  return { decls, dynamic };
}

// ファイルの中を読まずに保留にするかは、決まり/読めるファイルか.sql が、読み方と、大きさなどの事実から決める。読めるときは null
const unreadable = (facts) => judgeSync({ rules: path.join(HERE, '決まり/読めるファイルか.sql'), inputs: { ファイル: { 中身: facts } } }).出す物.保留;

// 画面のファイルが 0 件のときに止まる文と終了コードは、決まり/画面のファイルの有無.sql が決める。止まらないときは undefined
const noScreens = (count, project) => judgeSync({ rules: path.join(HERE, '決まり/画面のファイルの有無.sql'), inputs: { 画面: { 中身: { 数: count, プロジェクト: project } } } }).問題[0];

export function collect(project, startedAt) {
  const files = classify(project);
  if (noScreens(files.画面.length, project)) return null;
  const hashes = new Map();
  const values = new Map(CATEGORIES.map((c) => [c, new Map()]));
  const variables = [];
  const variableUses = new Map();
  const parts = new Map();
  const classUse = new Map();
  const defined = new Set();
  const loads = [];
  const holds = new Map();
  const screenLines = new Map();
  const typePlaces = [];

  const hold = (kind, what, file, line, quote, why, need) => {
    const key = `${kind}\n${what}`;
    const h = holds.get(key);
    if (h) h.回数++;
    else holds.set(key, { 種類: kind, 何が: what, ファイル: file, 行: line, 引用: quote, なぜ: why, 人が渡すもの: need, 回数: 1 });
  };
  const read = (rel) => {
    const full = path.join(project, rel);
    const skip = (bad) => { if (bad) hold(bad.種類, rel, rel, 0, '', bad.なぜ, bad.人が渡すもの); return bad !== null; };
    const size = fs.statSync(full).size;
    if (skip(unreadable({ 読み方: '文', 大きさ: size }))) return null;
    const buf = fs.readFileSync(full);
    if (skip(unreadable({ 読み方: '文', 大きさ: size, バイトの0: buf.includes(0) }))) return null;
    hashes.set(rel, sha64(buf));
    return decode(buf);
  };
  const addValue = (category, value, notation, occurrence) => {
    const map = values.get(category);
    // 内容の番号は分類と値から作るので、同じ分類の同じ値は、書き方が違っても 1 件にまとめる(書き方は先に出たもの)。
    if (!map.has(value)) map.set(value, { 値: value, 書き方: notation, 回数: 0, 出現: [] });
    const e = map.get(value);
    e.回数++;
    e.出現.push(occurrence);
  };
  const addDeclaration = (file, lines, d) => {
    const quote = (lines[d.行 - 1] ?? '').trim();
    // CSS の変数を使った回数を数えるため、値の中の var(--名前) を探す。
    for (const m of String(d.値).matchAll(/var\(\s*(--[\w-]+)/g)) variableUses.set(m[1], (variableUses.get(m[1]) ?? 0) + 1);
    // CSS、sass、less の変数の宣言を、書き出しの記号で見分ける。
    if (/^(--|\$|@)/.test(d.プロパティ)) variables.push({ 名前: d.プロパティ, 値: d.値, ファイル: file, 行: d.行, 引用: quote, セレクタ: d.セレクタ });
    for (const v of classifyDeclaration(d.プロパティ, d.値)) addValue(v.分類, v.値, v.書き方, { ファイル: file, 行: d.行, 引用: quote, プロパティ: d.プロパティ, セレクタ: d.セレクタ });
  };
  const addCss = (file, lines, css, options) => {
    const r = parseCss(css, options);
    for (const c of r.クラス) defined.add(c);
    for (const d of r.宣言) addDeclaration(file, lines, d);
    for (const l of r.読み込み) loads.push({ 種類: 'stylesheet', 先: l.先, ファイル: file, 行: l.行, 引用: (lines[l.行 - 1] ?? '').trim() });
    for (const a of r.適用) hold('クラス名の中の値', `${a.指令} ${a.値}`, file, a.行, (lines[a.行 - 1] ?? '').trim(), '値がクラス名の中にあり、css の宣言にない', 'クラス名が指す値の定義');
  };

  const screen = [];
  for (const rel of files.画面) {
    const text = read(rel);
    if (text === null) continue;
    screen.push(rel);
    const ext = path.extname(rel).toLowerCase();
    // Windows の改行のファイルでも、行の終わりに \r を残さないために、\r\n と \n の両方で分ける。
    const lines = text.split(/\r?\n/);
    screenLines.set(rel, lines);
    if (CSS_EXTS().has(ext)) {
      const bad = unreadable({ 読み方: '宣言', 拡張子: ext });
      if (bad) hold(bad.種類, rel, rel, 0, '', bad.なぜ, bad.人が渡すもの);
      else addCss(rel, lines, text, { lineComments: ext !== '.css' });
      continue;
    }
    const markup = parseMarkup(text, ext);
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
      if (!NOT_PARTS.has(el.tag) && (classes.length > 0 || (dynamic.length === 0 && (NATIVE_PARTS.has(el.tag) || el.仕組み)))) {
        // 種類の属性は、開きタグの type 属性の値。ない部品と、値を実行のときに組み立てる部品は null。
        let kind = null;
        const typeAttr = el.attrs.find((x) => x.name.toLowerCase() === 'type');
        if (typeAttr) {
          if (typeAttr.kind === 'string' && !TEMPLATE_OPEN().test(typeAttr.value)) kind = typeAttr.value.trim() === '' ? null : typeAttr.value.trim();
          else {
            typePlaces.push({ ファイル: rel, 行: el.行 });
            hold('組み立てる種類の属性', `${typeAttr.name}="${typeAttr.value.trim()}"`, rel, el.行, quoteLine, '種類の属性の値を実行のときに組み立てるので、ファイルを読むだけでは値が決まらない', '実行のときに付く種類の属性の値');
          }
        }
        const key = JSON.stringify([el.tag, kind, classes]);
        if (!parts.has(key)) parts.set(key, { タグ: el.tag, 種類の属性: kind, クラス: classes, 回数: 0, 出現: [], 出どころ: SOURCE_SCRIPT, ...(el.仕組み ? { 仕組みのタグ: true } : {}) });
        const p = parts.get(key);
        p.回数++;
        p.出現.push({ ファイル: rel, 行: el.行, 引用: el.引用 });
      }
      const selector = [el.tag, ...classes].join('.');
      for (const a of el.attrs) {
        const name = a.name.toLowerCase();
        if (name === 'style' && a.kind === 'string') {
          // 区切りで囲んだ所を除くと元の値と違う style は、実行のときに値が決まり、今の値として数えられないので、保留にする。
          const clean = a.value.replace(TEMPLATE_IN_VALUE(), '');
          if (clean !== a.value) hold('組み立てる style', a.value.trim(), rel, el.行, quoteLine, 'style の値を実行のときに組み立てる', '実行のときに当たる値');
          for (const d of parseCss(a.value, { firstLine: lineAt(text, a.at), selector }).宣言) if (!TEMPLATE_PAIR_OPEN().test(d.値)) addDeclaration(rel, lines, d);
          handled.push([a.at, a.at + a.value.length]);
        } else if ((name === 'style' && a.kind === 'expr') || isStyleBuilder()(a.name)) {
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
    // CSS を書くタグ付きテンプレートの中は、CSS として読む。
    for (const m of body.matchAll(TAGGED_CSS())) {
      const at = m.index + m[0].length - 1 - m[1].length;
      // 埋め込みの ${…} は css でないので消す。行の番号がずれないように、改行だけを残す。
      addCss(rel, lines, m[1].replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, (x) => x.replace(/[^\n]/g, ' ')), { firstLine: lineAt(text, at), selector: '&' });
      handled.push([at, at + m[1].length]);
    }
    // それ以外の JS の中の色は、どこに当たるかが決まらないので、保留にする。
    // JS のファイルでないときは、JS が script の要素の中だけにあるので、中身だけを取り出す。開きタグを分けて取るのは、その長さから中身の始まりの位置を求め、行の番号を合わせるため。
    const scripts = JS_EXTS.has(ext) ? [[0, body]] : [...body.matchAll(/(<script\b[^<>]*>)([\s\S]*?)<\/script\s*>/gi)].map((m) => [m.index + m[1].length, m[2]]);
    for (const [offset, source] of scripts) {
      // スクリプトの中の色の値を拾うため、引用符で囲んだ文字の全体が色の書き方のものだけを探す。
      for (const m of source.matchAll(/(["'`])(#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?)\([^)"'`\n]*\))\1/g)) {
        const at = offset + m.index;
        if (handled.some(([a, b]) => at >= a && at < b) || colorsIn('color', m[2]).length === 0) continue;
        const n = lineAt(text, at);
        hold('JS の中の値', m[2], rel, n, (lines[n - 1] ?? '').trim(), 'JS の中の文字列で、当たるプロパティが決まらない', 'その値を使う場所と使いみち');
      }
    }
    // style={…} でない JS の style のオブジェクトは、プロパティと値が同じ行にあっても、当たる要素が決まらない。
    if (JS_EXTS.has(ext)) {
      for (const m of body.matchAll(STYLE_OBJECT_CALL())) {
        const brace = body.indexOf('{', m.index);
        if (brace === -1) continue;
        const n = lineAt(text, m.index);
        hold('JS の中の値', `${rel} の style のオブジェクト`, rel, n, body.slice(brace, Math.min(skipBraces(body, brace), brace + 200)).trim(), 'JS のオブジェクトで見た目を決めている', 'オブジェクトの中の値');
      }
    }
  }

  // 画面のファイルに入れない css も、クラスの定義があるかを調べるために読む。
  for (const rel of files.css) {
    // 字下げで書く .sass は、波かっこがなく parse-css.mjs で読めないので、値を集めない(保留には別に入れる)。
    if (screen.includes(rel) || /\.sass$/i.test(rel)) continue;
    const full = path.join(project, rel);
    const bad = unreadable({ 読み方: 'クラスの定義', 大きさ: fs.statSync(full).size });
    if (bad) {
      hold(bad.種類, rel, rel, 0, '', bad.なぜ, bad.人が渡すもの);
      continue;
    }
    // 「//」のコメントは scss と less だけの書き方なので、.css では読まない。
    for (const c of parseCss(decode(fs.readFileSync(full)), { lineComments: !/\.css$/i.test(rel) }).クラス) defined.add(c);
  }
  for (const rel of files.設定) {
    if (read(rel) !== null) hold('値を決める設定ファイル', rel, rel, 1, '', '設定ファイルの値は、画面の宣言として読まない', '設定ファイルの中の値の正本かどうか');
  }

  const documents = [];
  for (const rel of files.文書) {
    const full = path.join(project, rel);
    const bad = unreadable({ 読み方: '文書', 大きさ: fs.statSync(full).size });
    if (bad) {
      hold(bad.種類, rel, rel, 0, '', bad.なぜ, bad.人が渡すもの);
      continue;
    }
    const text = decode(fs.readFileSync(full));
    // 英字の語は、ほかの語の一部(suite の中の ui など)に当てないため、前後が英字でないものだけを探す。
    const found = DOC_WORDS.filter((w) => (/^[a-z]+$/.test(w) ? new RegExp(`(?<![A-Za-z])${w}s?(?![A-Za-z])`, 'i').test(text) : text.includes(w)));
    if (found.length === 0) continue;
    hashes.set(rel, sha64(fs.readFileSync(full)));
    // 行数が改行の種類で変わらないように、\r\n と \n の両方で分ける。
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
  // 同じ入力からいつも同じ並びの JSON を作るため、名前の順に並べる。
  for (const [name, u] of [...classUse].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    classes[name] = { 回数: u.回数, ファイルの数: u.files.size, 定義がある: defined.has(name) };
    if (!defined.has(name)) {
      undefinedClasses.push(name);
      hold(UNDEFINED_KIND, name, u.first.ファイル, u.first.行, u.first.引用, 'このクラスを定義する css がリポジトリの中にない', 'クラスの定義');
      holds.get(`${UNDEFINED_KIND}\n${name}`).回数 = u.回数;
    }
  }

  const partList = [...parts.values()].map((p, i) => ({ id: `C${String(i + 1).padStart(3, '0')}`, ...p }));
  const grouped = groupParts(partList);
  for (const h of grouped.保留) hold(h.種類, h.何が, h.ファイル, h.行, h.引用, h.なぜ, h.人が渡すもの);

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

  // 値の id は、分類の順に、回数の多い順の通し番号(V001 から)。
  let valueNumber = 0;
  // よく使われる値が先に来るように回数の多い順に並べ、同じ回数の並びが実行ごとに変わらないように、値の文字の順でも並べる。
  const valueLists = Object.fromEntries(CATEGORIES.map((c) => [c, [...values.get(c).values()].sort((a, b) => b.回数 - a.回数 || (a.値 < b.値 ? -1 : 1)).map((e) => ({ id: `V${String(++valueNumber).padStart(3, '0')}`, ...e }))]));
  const result = {
    調べた範囲: {
      プロジェクトのフォルダ: slash(project),
      開始日時: startedAt,
      外したフォルダ: files.外したフォルダ,
      画面のファイルだけ外したフォルダ: files.画面だけ外したフォルダ,
      画面のファイルの数: screen.length,
      部品の総数: partList.length,
      文書の候補の総数: documents.length,
      // 同じ入力からいつも同じ並びの JSON を作るため、パスの順に並べる。
      ファイル: [...hashes].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([p, sum]) => ({ パス: p, sha256: sum })),
    },
    値: valueLists,
    CSS変数: variables.map((v) => ({ ...v, 使った回数: variableUses.get(v.名前) ?? 0 })),
    部品: partList,
    クラス: classes,
    組: grouped.組,
    外部: { 読み込み: loads, 定義のないクラス: undefinedClasses },
    文書の候補: documents,
    保留: [...holds.values()],
    部品のまとまり: grouped.部品のまとまり,
  };
  addContentIds(result);
  // 値の使いみちごとの見つかり方は、値と部品と定義のないクラスが決まったあとに、値の使いみちの表から計算する。
  result[FINDINGS_KEY] = buildFindings(result);
  // 画面のファイルの一覧は、JSON に書かず、step 3-1 の標準出力にだけ出す。
  Object.defineProperty(result, '画面のファイル', { value: screen, enumerable: false });
  // 部品の候補になりうる場所の一覧も、JSON に書かず、step 3-1 が一時フォルダに書く。
  Object.defineProperty(result, '候補になりうる場所', { value: findPlaces(result, screenLines, typePlaces), enumerable: false });
  return result;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  if (argv.length !== 4 || argv.some((a) => !a)) return stop(2, 'collect-inventory.mjs の引数が 4 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/collect-inventory.mjs" "<プロジェクトのフォルダ>" "<結果のフォルダ>" "<開始日時>" "<一時フォルダのパス>" の形で、もう一度実行する。');
  const [project, results, startedAt, tmp] = argv;
  try {
    const inv = collect(path.resolve(project), startedAt);
    if (!inv) {
      const none = noScreens(0, project);
      return stop(none.終了, none.理由, none.直し方);
    }
    const inventoryFile = path.join(results, JSON_NAME);
    writeInventory(inventoryFile, inv);
    const placesFile = path.join(tmp, PLACES_NAME);
    fs.writeFileSync(placesFile, JSON.stringify(inv.候補になりうる場所, null, 2) + '\n');
    // 形の確かめの結果を受けて止まるかと、止まる文と、終了コードは、決まり/候補になりうる場所の一覧の形.sql が決める
    const shape = checkShape(PLACES_SCHEMA, placesFile);
    const { 問題: [bad] } = judgeSync({ rules: path.join(HERE, '決まり/候補になりうる場所の一覧の形.sql'), inputs: { 確かめ: { 中身: { code: shape.code, 道具: noAjv(shape.lines[0]), 名前: PLACES_NAME } } } });
    if (bad) return stop(bad.終了, bad.理由.replace('{0}', () => shape.lines.slice(0, 3).join('、')), bad.直し方);
    process.stdout.write(JSON.stringify({ 画面のファイルの数: inv.調べた範囲.画面のファイルの数, 部品の総数: inv.部品.length, 文書の候補の総数: inv.文書の候補.length, 保留の数: inv.保留.length, 画面のファイル: inv.画面のファイル }) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof InventoryError) return stop(noAjv(e.reason) ? 8 : e.終了, e.reason, e.next);
    if (e instanceof AssetError) return noAjv(e.message) ? stop(8, e.reason, '前提ツールを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の全体の決まりの「終了コード 8」)。') : stop(2, e.reason, e.next);
    return stop(2, `collect-inventory.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, 'プロジェクトと結果のフォルダの権限を確かめてから、もう一度依頼する。');
  }
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
