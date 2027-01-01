#!/usr/bin/env node
// 目的: 部品として、宣言 1 件(プロパティと値)を、色、書体、文字の大きさ、文字の太さ、行の高さ、字間、余白、角の丸み、影、動きの値に分け、値と書き方をそろえる
// 引数: "<プロパティ>" "<値>"
// 読むもの: 共通/scripts/決まり/まとめ.sql/単位の外れ.sql (hasForeignUnit の合否)
// 書くもの: なし(標準出力に [{"分類", "値", "書き方"}] の 1 行の JSON)
// 終了コード: 0 は分けた(当たる値がないときは空の配列)。2 は呼び出しの誤り
import { fileURLToPath } from 'node:url';
import { judgeSync } from './shared/確かめる.mjs';
import { 止まる文 } from './shared/止まる文.mjs';
import { 直接か } from './shared/動作を選ぶ.mjs';

export const CATEGORIES = ['色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '字間', '余白', '角の丸み', '影', '動き'];

const NAMED = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '));
// 色の名前(red など)を色と数えてよいプロパティだけを見分ける。
const COLOR_PROP = /^(--|\$|@)|color|background|border|outline|shadow|^fill$|^stroke$|^column-rule|^text-decoration/;
// 見た目の値を持たない語(inherit など)を、値の一覧から除く。
const IGNORE = /^(inherit|initial|unset|revert|revert-layer|none|auto|normal|transparent|currentcolor)$/i;

// 括弧の中の区切りを残して、深さ 0 の区切りで分ける。
export function splitTop(value, sep) {
  const out = [''];
  let depth = 0;
  let quote = '';
  for (const c of value) {
    if (quote) { if (c === quote) quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth === 0 && sep.test(c)) { out.push(''); continue; }
    out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

export function colorsIn(prop, value) {
  const out = [];
  // url() と引用符の中の文字を、色の値と読み違えないように消す。
  let v = value.replace(/url\([^)]*\)/gi, ' ').replace(/"[^"]*"|'[^']*'/g, ' ');
  // 関数の形の色を拾う。引数に変数を持つものは、値が決まらないので拾わない。
  v = v.replace(/(?<![\w-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(([^()]*(?:\([^()]*\)[^()]*)*)\)/gi, (m, fn, args) => {
    // 変数($、@ を含む)がない引数だけを残し、カンマと空白の書き方だけが違う色を 1 種類に数えるため、空白をそろえる。
    if (!/var\(|\$|@/.test(args)) out.push({ 値: `${fn}(${args.trim().replace(/\s*([,/])\s*/g, '$1').replace(/\s+/g, ' ')})`.toLowerCase(), 書き方: fn.toLowerCase() });
    return ' ';
  });
  // 16 進数の色を拾う。桁の数が色に合わない # の語は除く。
  v = v.replace(/(?<![\w&-])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g, (m, h) => {
    const full = h.length <= 4 ? [...h].map((c) => c + c).join('') : h;
    out.push({ 値: `#${full.toLowerCase()}`, 書き方: 'hex' });
    return ' ';
  });
  if (COLOR_PROP.test(prop)) {
    // 色の名前を拾う。変数の名前、クラスの名前、関数の名前の一部は除く。
    for (const m of v.matchAll(/(?<![\w$@.-])[A-Za-z]+(?![\w(-])/g)) {
      if (NAMED.has(m[0].toLowerCase())) out.push({ 値: m[0].toLowerCase(), 書き方: 'name' });
    }
  }
  return out;
}

export function notationOf(token) {
  // 計算の式は、単位が 1 つに決まらないので、書き方を「式」とする。
  if (/^(calc|min|max|clamp)\(/i.test(token)) return '式';
  // 数値と単位を分け、単位を書き方とする。
  const unit = token.match(/^-?(?:\d+\.?\d*|\.\d+)([a-z%]*)$/i);
  if (unit) return unit[1] ? unit[1].toLowerCase() : '数値';
  return '言葉';
}

const OTHER_UNITS = 'pt|pc|mm|cm|in|q|%|[sld]?v(?:h|w|i|b|min|max)|ex|rex|ch|rch|cap|rcap|ic|ric|lh|rlh|cq(?:w|h|i|b|min|max)';
// 単位を持つ数を、数と単位に分けて拾う。前が名前の字か「#」の数は、クラスの名前や色の一部なので外す。
const WITH_UNIT = /(?<![\w#.-])-?((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+)(?![A-Za-z0-9])/gi;
// 色の関数の始まりを見つける。前が名前の字のときは、ほかの関数の名前の一部なので外す。
const COLOR_CALL = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i;
// 色の関数を、入れ子の括弧ごと外す。
function withoutColorCalls(text) {
  let out = text;
  for (let m = out.match(COLOR_CALL); m; m = out.match(COLOR_CALL)) {
    let depth = 1;
    let i = m.index + m[0].length;
    for (; i < out.length && depth > 0; i++) depth += out[i] === '(' ? 1 : out[i] === ')' ? -1 : 0;
    out = `${out.slice(0, m.index)} ${out.slice(i)}`;
  }
  return out;
}
// 値が、px、em、rem のほかの長さの単位を持つ数(0 を除く)を含むか。色の関数と # の色の中の % は、長さでないので外す。合否は 決まり/まとめ.sql/単位の外れ.sql が決める
export function hasForeignUnit(value) {
  // 「#」の色の中の英数字を、単位を持つ数と読み違えないように消す。
  const bare = withoutColorCalls(String(value)).replace(/#[0-9a-fA-F]{3,8}/g, ' ');
  const 数 = [...bare.matchAll(WITH_UNIT)].map((m) => [m[1], m[2]]);
  return judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/単位の外れ.sql', import.meta.url)), inputs: { 値: { 中身: { 数 } } } }).出す物.外れ;
}

// 変数の参照は、値が 1 つに決まらないので、値に数えない。
const usable = (t) => t && !IGNORE.test(t) && !/^var\(/i.test(t) && !/^-?[$@]/.test(t);
// 計算の式は、中の変数の名前が大文字と小文字を区別するので、小文字にそろえない。
const measure = (分類, t) => ({ 分類, 値: /^(calc|min|max|clamp)\(/i.test(t) ? t : t.toLowerCase(), 書き方: notationOf(t) });

function family(value) {
  if (!usable(value)) return [];
  // 引用符の有無だけが違う書体を 1 種類に数えるため、前後の引用符を除く。
  return [{ 分類: '書体', 値: splitTop(value, /,/).map((f) => f.replace(/^["']|["']$/g, '')).join(', '), 書き方: '名前の並び' }];
}

function weight(t) {
  // normal は、単位も数も持たないが、太さ 400 と決まっているので残す。
  if (!usable(t) && !/^normal$/i.test(t)) return [];
  const word = { normal: '400', bold: '700' }[t.toLowerCase()];
  return [{ 分類: '文字の太さ', 値: word ?? t.toLowerCase(), 書き方: word ? '言葉' : notationOf(t) }];
}

export function classifyDeclaration(prop, raw) {
  const value = String(raw).trim();
  const out = colorsIn(prop, value).map((c) => ({ 分類: '色', ...c }));
  // 空白とカンマの書き方だけが違う値を 1 種類に数えるため、前後の空白をそろえる。
  const whole = (分類, t) => (usable(t) ? [{ 分類, 値: t.replace(/\s+/g, ' ').replace(/\s*,\s*/g, ','), 書き方: '組み合わせ' }] : []);
  const single = (分類, t) => (usable(t) ? [measure(分類, t)] : []);
  if (prop === 'font-family') out.push(...family(value));
  else if (prop === 'font-size') out.push(...single('文字の大きさ', value));
  else if (prop === 'font-weight') out.push(...weight(value));
  else if (prop === 'line-height') out.push(...single('行の高さ', value));
  else if (prop === 'letter-spacing') out.push(...single('字間', value));
  else if (prop === 'font') {
    // font の一括指定の 1 つの値から、大きさ、行の高さ、書体を分ける。
    const m = value.match(new RegExp(`^(.*?)(?<![\\w.])(-?(?:\\d+\\.?\\d*|\\.\\d+)(?:px|rem|em|${OTHER_UNITS})|(?:x{1,2}-)?(?:small|large)|medium)(?:\\s*\\/\\s*([\\w.%]+))?\\s+(.+)$`, 'i'));
    if (m) {
      out.push(...single('文字の大きさ', m[2]), ...(m[3] ? single('行の高さ', m[3]) : []), ...family(m[4]));
      // 大きさの前の語のうち、太さを表すものだけを拾う。
      for (const t of m[1].split(/\s+/)) if (/^(bold|bolder|lighter|[1-9]00)$/i.test(t)) out.push(...weight(t));
    }
  // 余白のプロパティ(向きを付けた形と gap を含む)を見分け、0 の値は除く。
  } else if (/^(margin|padding)(-[a-z-]+)?$|^(grid-)?((row|column)-)?gap$/.test(prop)) {
    // 1 つの宣言が 4 つまでの余白を持つので、空白で分ける。0 は余白がない意味なので除く。
    for (const t of splitTop(value, /\s/)) if (!/^-?0[a-z%]*$/i.test(t)) out.push(...single('余白', t));
  // 角の丸みのプロパティ(角ごとの形を含む)を見分け、0 の値は除く。
  } else if (/^border(-[a-z]+)*-radius$/.test(prop)) {
    // 横と縦の丸みは「/」で分かれるので、空白と「/」で分ける。0 は丸みがない意味なので除く。
    for (const t of splitTop(value, /[\s/]/)) if (!/^-?0[a-z%]*$/i.test(t)) out.push(...single('角の丸み', t));
  } else if (prop === 'box-shadow' || prop === 'text-shadow') out.push(...whole('影', value));
  // 動きのプロパティを見分け、0 秒の値は除く。
  else if (/^(transition|animation)(-(duration|delay|timing-function))?$/.test(prop)) {
    // 2 つ以上の動きは、カンマで並ぶので分ける。0 秒は動きがない意味なので除く。
    for (const t of splitTop(value, /,/)) if (!/^0m?s$/i.test(t)) out.push(...whole('動き', t));
  }
  return out;
}

function main(argv) {
  if (argv.length !== 2) { process.stderr.write(`${止まる文('classify-values.mjs の引数が 2 つでない。', 'プロパティと値を渡して、もう一度実行する。')}\n`); return 2; }
  process.stdout.write(JSON.stringify(classifyDeclaration(argv[0], argv[1])) + '\n');
  return 0;
}

if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
