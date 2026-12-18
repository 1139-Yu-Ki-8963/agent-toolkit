#!/usr/bin/env node
// 目的: step 3-1 が使う部品として、画面のファイル(html、各種テンプレート、jsx、vue、js など)から、要素(タグ、属性、行、引用)、style の塊、読み込み、JS の中の文字列を取り出し、class の値を決まったクラスと組み立てるクラスに分ける
// 引数: "<画面のファイルのパス>"
// 読むもの: <画面のファイルのパス>、assets/標準のタグの名前.json、assets/画面のファイルの書き方.json(project-files.mjs 経由。拡張子の分類、コメントの区切り、テンプレートの区切り、クラスを組み立てる属性の名前の形)
// 書くもの: なし(標準出力に {"要素", "style", "読み込み"} の 1 行の JSON)
// 終了コード: 0 は取り出した。2 は呼び出しの誤りか、ファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOTATION, anyOf, escapeRegExp, extsOf, pairsSource, TEMPLATE_PAIRS, TEMPLATE_OPEN_SOURCE } from './project-files.mjs';

const STANDARD = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', '標準のタグの名前.json'), 'utf8'));
const STANDARD_TAGS = new Set([...STANDARD.HTML, ...STANDARD.SVG].map((t) => t.toLowerCase()));
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
export const JS_EXTS = new Set(['.js', '.ts', '.mjs', '.cjs', '.jsx', '.tsx']);
// 部品とスクリプトの拡張子のファイルは、大文字で始まるタグを部品の名前として読み、JS のコメントと読み込みを読む。
const COMPONENT_EXTS = extsOf('部品', 'スクリプト');
// コメントの区切りのどれかで囲んだ所(閉じがあるものだけ)。一覧の順に試すので、長い開きを先に書いた区切りが勝つ。
const COMMENTS = new RegExp(pairsSource(NOTATION['コメントの区切り']), 'g');
// テンプレートの区切りのどれかで囲んだ所。
const TEMPLATE_PAIRS_SOURCE = pairsSource(TEMPLATE_PAIRS);
const isClassBuilder = anyOf(NOTATION['クラスを組み立てる属性の名前の形'], 'i');
const QUOTE_LINES = 20;
const QUOTE_CHARS = 1000;

const blank = (s) => s.replace(/[^\n]/g, ' ');
// 大きいファイルで何度も呼ぶので、直前の文の改行の位置を持っておいて、二分で探す。
let cached = { text: null, breaks: [] };
export const lineAt = (text, index) => {
  if (cached.text !== text) {
    const breaks = [];
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) breaks.push(i);
    cached = { text, breaks };
  }
  let low = 0;
  let high = cached.breaks.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (cached.breaks[mid] < index) low = mid + 1;
    else high = mid;
  }
  return low + 1;
};

// コメントを、行と位置を変えないように空白にする。マークアップとテンプレートのコメントは、設定の JSON の「コメントの区切り」で、閉じがあるものだけを消す(開きが値を組み立てる書き方と同じ字のときに、ファイルの終わりまで消さないため)。
// JS の「//」は、行の頭にあるものだけを消す(URL と本文の「//」を残すため)。
export function blankComments(text, ext) {
  let out = text.replace(COMMENTS, blank);
  if (COMPONENT_EXTS.has(ext)) {
    out = out.replace(/(^|[\s{};(,])(\/\*[\s\S]*?(?:\*\/|$))/g, (m, head, c) => head + blank(c)).replace(/(^[ \t]*)(\/\/[^\n]*)/gm, (m, head, c) => head + blank(c));
  }
  return out;
}

// i の位置の引用符の閉じ引用符の次の位置を返す。
function skipString(text, i) {
  const q = text[i];
  for (let j = i + 1; j < text.length; j++) {
    if (text[j] === '\\') j++;
    else if (text[j] === q) return j + 1;
  }
  return text.length;
}

// i の位置の { に対する } の次の位置を返す。
export function skipBraces(text, i) {
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (c === '"' || c === "'" || c === '`') j = skipString(text, j) - 1;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j + 1;
  }
  return text.length;
}

const skipTo = (text, i, close) => { const n = text.indexOf(close, i); return n === -1 ? text.length : n + close.length; };

// i の位置がテンプレートのタグの始まりなら、その終わりの次の位置を返す。始まりでなければ -1。
// 引用符で囲んだ値の中でも、テンプレートのタグの中の引用符では、値を終わらせない。
// テンプレートの区切りは、設定の JSON の「テンプレートの区切り」から読む。
function skipTemplateTag(text, i) {
  for (const [open, close] of TEMPLATE_PAIRS) if (text.startsWith(open, i)) return skipTo(text, i, close);
  if (text.startsWith('${', i) || text.startsWith('#{', i)) return skipBraces(text, i + 1);
  return -1;
}

// 開始タグの中の「<c:if test="…">」「<#if x>」「</c:if>」のような、山かっこで書くテンプレートのタグを、閉じの「>」の次の位置まで飛ばす。
function skipAngleTemplate(text, i) {
  for (let j = i + 1; j < text.length; j++) {
    const c = text[j];
    if (c === '"' || c === "'") j = skipString(text, j) - 1;
    else if (c === '>') return j + 1;
  }
  return text.length;
}

// 開きタグの属性を読む。読めないときは null。
function readOpenTag(text, i) {
  const attrs = [];
  const limit = Math.min(text.length, i + 5000);
  while (i < limit) {
    const c = text[i];
    if (c === '>') return { attrs, end: i + 1, selfClosing: false };
    if (c === '/' && text[i + 1] === '>') return { attrs, end: i + 2, selfClosing: true };
    if (/\s/.test(c) || c === '/') { i++; continue; }
    // 「{」で始まる所は、括弧の対で飛ばす。そのほかのテンプレートの区切りは、閉じまで飛ばす。
    if (c === '{') { i = skipBraces(text, i); continue; }
    const template = skipTemplateTag(text, i);
    if (template !== -1) { i = template; continue; }
    if (c === '<' && /[A-Za-z#@/]/.test(text[i + 1] ?? '')) { i = skipAngleTemplate(text, i); continue; }
    if (c === '<') return null;
    const name = /[^\s=/>"'<{]+/y;
    name.lastIndex = i;
    const nm = name.exec(text);
    if (!nm) { i++; continue; }
    i = name.lastIndex;
    const eq = /\s*=\s*/y;
    eq.lastIndex = i;
    if (!eq.exec(text)) { attrs.push({ name: nm[0], value: '', kind: 'none' }); continue; }
    i = eq.lastIndex;
    let end;
    if (text[i] === '"' || text[i] === "'") {
      // テンプレートのタグの中の同じ引用符で、値を終わらせない。
      end = i + 1;
      while (end < text.length && text[end] !== text[i]) {
        const template = skipTemplateTag(text, end);
        end = template !== -1 ? template : end + 1;
      }
      attrs.push({ name: nm[0], value: text.slice(i + 1, end), kind: 'string', at: i + 1 });
      i = end + 1;
    } else if (text[i] === '{') {
      end = skipBraces(text, i);
      attrs.push({ name: nm[0], value: text.slice(i + 1, end - 1), kind: 'expr', at: i + 1 });
      i = end;
    } else {
      const bare = new RegExp(`(?:${TEMPLATE_PAIRS_SOURCE}|[^\\s>])+`, 'y');
      bare.lastIndex = i;
      const b = bare.exec(text);
      attrs.push({ name: nm[0], value: b ? b[0] : '', kind: 'string', at: i });
      i = b ? bare.lastIndex : i + 1;
    }
  }
  return null;
}

// 開きタグから閉じタグまでを引用にする。閉じタグが遠いときは、開きタグだけにする。
function quoteOf(text, blanked, start, tag, open) {
  if (open.selfClosing || VOID.has(tag.toLowerCase())) return text.slice(start, open.end);
  const scan = new RegExp(`<(/?)${tag.replace(/[.]/g, '\\.')}(?![\\w:.-])`, 'g');
  scan.lastIndex = open.end;
  let depth = 1;
  for (let m = scan.exec(blanked); m && m.index - start < QUOTE_CHARS; m = scan.exec(blanked)) {
    if (m[1]) depth--;
    else if (readOpenTag(blanked, scan.lastIndex)?.selfClosing !== true) depth++;
    if (depth === 0) {
      const end = blanked.indexOf('>', m.index) + 1;
      const q = text.slice(start, end);
      if (end > 0 && q.length <= QUOTE_CHARS && q.split('\n').length <= QUOTE_LINES) return q;
      break;
    }
  }
  return text.slice(start, open.end);
}

// タグが HTML か SVG の標準のタグかを返す。jsx などでは、大文字で始まる名前は部品の名前なので、標準のタグにしない。
export function isStandardTag(tag, ext) {
  if (COMPONENT_EXTS.has(ext) && /^[A-Z]/.test(tag)) return false;
  return STANDARD_TAGS.has(tag.toLowerCase());
}

// HTML と SVG の標準のタグのどちらにもないタグは、すべて要素として取り出し、仕組み を真にする(部品の仕組みのタグ)。
export function parseMarkup(text, ext) {
  const styles = [];
  let body = blankComments(text, ext);
  body = body.replace(/(<style\b([^<>]*)>)([\s\S]*?)(<\/style\s*>)/gi, (m, open, attrs, css, close, index) => {
    styles.push({ css, 行: lineAt(text, index + open.length), lineComments: /lang\s*=\s*["'](scss|less)/i.test(attrs) });
    return open + blank(css) + close;
  });
  const elements = [];
  const loads = [];
  const re = new RegExp(`<([A-Za-z][\\w:.-]*)(?=[\\s/>]|${TEMPLATE_PAIRS.map(([o]) => escapeRegExp(o)).join('|')})`, 'g');
  for (let m = re.exec(body); m; m = re.exec(body)) {
    const tag = m[1];
    if (COMPONENT_EXTS.has(ext) && /[\w$]/.test(body[m.index - 1] ?? '')) continue;
    const lower = tag.toLowerCase();
    const mechanism = !isStandardTag(tag, ext);
    const open = readOpenTag(body, re.lastIndex);
    if (!open) continue;
    const element = { tag: mechanism ? tag : lower, 仕組み: mechanism, attrs: open.attrs, 行: lineAt(text, m.index), start: m.index, end: open.end, 引用: quoteOf(text, body, m.index, tag, open) };
    elements.push(element);
    const attr = (n) => open.attrs.find((a) => a.name.toLowerCase() === n)?.value;
    if (lower === 'link' && /stylesheet/i.test(attr('rel') ?? '') && attr('href')) loads.push({ 種類: 'stylesheet', 先: attr('href'), 行: element.行, 引用: element.引用 });
    if (lower === 'script' && attr('src')) loads.push({ 種類: 'script', 先: attr('src'), 行: element.行, 引用: element.引用 });
  }
  if (COMPONENT_EXTS.has(ext)) {
    const imp = /(?:^[ \t]*import\s+(?:[\w*{}\s,$]+?\sfrom\s+)?|^[ \t]*export\s+[\w*{}\s,$]+?\sfrom\s+|\bimport\(\s*|\brequire\(\s*)(["'])([^"'\n]+)\1/gm;
    const lines = text.split('\n');
    for (const m of body.matchAll(imp)) {
      const to = m[2];
      const css = /\.(css|scss|sass|less)([?#].*)?$/i.test(to);
      // 相対パスの JS の読み込みは、リポジトリの中の部品どうしのつながりなので、外の読み込みに入れない。
      if (!css && /^(\.|\/|@\/|~\/)/.test(to)) continue;
      const n = lineAt(text, m.index + m[0].length);
      loads.push({ 種類: css ? 'stylesheet' : 'import', 先: to, 行: n, 引用: lines[n - 1].trim() });
    }
  }
  return { 要素: elements, style: styles, 読み込み: loads, 本文: body };
}

// 値を組み立てる書き方: テンプレートの区切り(設定の JSON)、「${…}」「#{…}」、「{…}」、山かっこのタグ。
const TEMPLATE = new RegExp(`${TEMPLATE_PAIRS_SOURCE}|\\$\\{[^{}]*\\}|#\\{[^{}]*\\}|\\{[^{}]*\\}|<[^<>]*>`, 'g');
export const TEMPLATE_OPEN = new RegExp(TEMPLATE_OPEN_SOURCE);

// 関数の呼び出し 1 つだけの値(「識別子(…)」か「識別子.識別子(…)」)。関数の名前は問わない。
const JOINER = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?\(([\s\S]*)\)$/;
// 最初の「(」の対の「)」が、値の最後の字かを返す(「a(b) || c(d)」のような 2 つの呼び出しを 1 つと読まないため)。
function isSingleCall(source) {
  let depth = 0;
  let quote = '';
  for (let i = source.indexOf('('); i < source.length; i++) {
    const c = source[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; }
    else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i === source.length - 1;
  }
  return false;
}
// 呼び出しの引数を、いちばん外の「,」で分ける。
function topLevelArgs(source) {
  const args = [''];
  let depth = 0;
  let quote = '';
  for (const c of source) {
    if (quote) { if (c === quote) quote = ''; }
    else if (c === '"' || c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) { args.push(''); continue; }
    args[args.length - 1] += c;
  }
  return args.map((x) => x.trim()).filter(Boolean);
}

// class の属性から、決まったクラスと、組み立てる値かを分ける。クラスを組み立てる属性は、名前が設定の JSON の「クラスを組み立てる属性の名前の形」のどれかに合う属性(拡張子を問わない)。
export function classesFrom(element) {
  const classes = [];
  const dynamic = [];
  for (const a of element.attrs) {
    const name = a.name.toLowerCase();
    if (name === 'class' || name === 'classname') {
      let value = a.value;
      if (a.kind === 'expr') {
        const literal = value.trim().match(/^(["'`])([^"'`]*)\1$/);
        const template = value.trim().match(/^`([^`]*)`$/);
        if (template) value = template[1];
        else if (literal) value = literal[2];
        else if (JOINER.test(value.trim()) && isSingleCall(value.trim())) {
          // join("a b", 条件 && "c") のような関数の呼び出しは、引数のうち文字列そのものだけを決まったクラスにし、ほかは保留にする。
          const args = topLevelArgs(value.trim().match(JOINER)[1]);
          const fixedArgs = args.map((x) => x.match(/^(["'])([^"']*)\1$/)).filter(Boolean);
          classes.push(...fixedArgs.flatMap((x) => x[2].split(/\s+/)).filter(Boolean));
          if (fixedArgs.length !== args.length) dynamic.push(`${a.name}={${a.value.trim()}}`);
          continue;
        }
        else { dynamic.push(`${a.name}={${a.value.trim()}}`); continue; }
      }
      // {…} とテンプレートの区切りは、部品とテンプレートのファイルで値を組み立てる書き方。
      const fixed = value.replace(TEMPLATE, '\u0000');
      if (fixed !== value) dynamic.push(`${a.name}="${a.value.trim()}"`);
      // 組み立てる値に隣り合う文字は、クラスの名前の一部なので、クラスにしない。
      classes.push(...fixed.split(/\s+/).filter((t) => t && !t.includes('\u0000')));
    } else if (isClassBuilder(a.name)) {
      dynamic.push(`${a.name}="${a.value.trim()}"`);
    }
  }
  return { classes: [...new Set(classes)].sort(), dynamic };
}

function main(argv) {
  const stop = (reason) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: 画面のファイルのパスを 1 つ渡して、もう一度実行する。\n`); return 2; };
  if (argv.length !== 1) return stop('parse-markup.mjs の引数が 1 つでない。');
  let text;
  try { text = fs.readFileSync(argv[0], 'utf8'); } catch (e) { return stop(`${argv[0]} を読めない(${e.code ?? e.message})。`); }
  const r = parseMarkup(text, path.extname(argv[0]).toLowerCase());
  process.stdout.write(JSON.stringify({ 要素: r.要素, style: r.style, 読み込み: r.読み込み }) + '\n');
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
