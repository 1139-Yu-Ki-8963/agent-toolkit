#!/usr/bin/env node
// 目的: step 3-1 が使う部品として、css、scss、less の文を、宣言(プロパティ、値、行、セレクタ)、読み込み(@import)、定義するクラス、変数の定義、クラスの名前で値を書く指令の文(適用)に分ける
// 引数: "<css か scss か less のファイルのパス>"
// 読むもの: <css か scss か less のファイルのパス>、assets/画面のファイルの書き方.json と references/画面のファイルの書き方.schema.json(project-files.mjs 経由。クラスの名前で値を書く CSS の指令)
// 書くもの: なし(標準出力に {"宣言", "読み込み", "クラス", "適用"} の 1 行の JSON)
// 終了コード: 0 は分けた。2 は呼び出しの誤りか、ファイルを読めないか、設定の JSON が形のファイルに合わないか確かめられない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NOTATION } from './project-files.mjs';
import { AssetError, once } from './read-asset.mjs';

const DIRECTIVES = once(() => NOTATION()['クラスの名前で値を書く CSS の指令']);
// 行の番号と位置を変えずに消すため、改行のほかの文字を空白にする。
const blank = (s) => s.replace(/[^\n]/g, ' ');

// コメントを、行と位置を変えないように空白にする。文字列の中は残す。lineComments は scss と less の「//」のコメント。
export function blankCssComments(text, lineComments = false) {
  // コメントを消すときに、引用符と url() の中の /* と // を残すため、残す文字を先に当てる。
  const re = lineComments ? /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|url\(\s*[^)"'\n]*\))|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*/g : /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?(?:\*\/|$)/g;
  // 残す文字に当たった所は、値として読むので、そのまま返す。
  return text.replace(re, (m, keep) => (keep ? m : blank(m)));
}

export function selectorClasses(selector) {
  const out = [];
  // 属性の値と引用符の中の . を、クラスと読み違えないように消す。
  const bare = selector.replace(/\[[^\]=]*=[^\]]*\]/g, ' ').replace(/"[^"]*"|'[^']*'/g, ' ');
  // クラスの名前を拾う。\ で書いた記号と、日本語の名前も名前に含める。
  for (const m of bare.matchAll(/\.((?:\\.|[A-Za-z_-]|[^\x00-\x7f])(?:\\.|[A-Za-z0-9_-]|[^\x00-\x7f])*)/g)) out.push(m[1].replace(/\\(.)/g, '$1'));
  return out;
}

// 入れ子の中の & は親のセレクタを指すので、親に置き換えて、入れ子でない 1 つのセレクタにそろえる。
const nest = (parent, child) => {
  if (!child.includes('&') || !parent) return child;
  // & は 1 つのセレクタに 2 回以上書けるので、すべてを置き換える。
  return child.split(',').flatMap((c) => parent.split(',').map((p) => c.trim().replace(/&/g, p.trim()))).join(', ');
};

// text は CSS の文。firstLine は、text の 1 行目がファイルの何行目か。selector は、宣言だけの文(style 属性)のセレクタ。
export function parseCss(text, { firstLine = 1, lineComments = false, selector = '' } = {}) {
  // sass と less の埋め込み #{…} と @{…} の波かっこを、規則の始まりと終わりに数えないため、行と位置を変えない同じ長さの x にする。
  const src = blankCssComments(text, lineComments).replace(/[#@]\{[^{}\n]*\}/g, (m) => 'x'.repeat(m.length));
  const result = { 宣言: [], 読み込み: [], クラス: [], 適用: [] };
  const stack = [];
  let buf = '';
  let start = null;
  let line = firstLine;
  let quote = '';
  let paren = 0;
  const current = () => (stack.length ? stack[stack.length - 1] : selector);
  const flush = () => {
    const s = buf.trim();
    const at = start;
    buf = '';
    start = null;
    if (!s) return;
    // 読み込みの文(@import、sass の @use と @forward)を見分ける。
    const imp = s.match(/^@(?:import|use|forward)\s+(.+)$/s);
    if (imp) {
      // 読み込みの先を、url() の形と、引用符だけの形の両方から取り出す。
      for (const m of imp[1].matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)|["']([^"']+)["']/g)) result.読み込み.push({ 先: m[1] ?? m[2], 行: at });
      return;
    }
    // クラスの名前で値を書く指令(設定の JSON)で始まる文は、宣言にせず、指令と値を分ける。指令の後ろに「:」を付ける書き方でも同じ値になるように、「:」も除く。
    const directive = DIRECTIVES().find((x) => s.startsWith(x) && /[\s:]/.test(s[x.length] ?? ''));
    if (directive) { result.適用.push({ 指令: directive, 値: s.slice(directive.length).replace(/^\s*:?/, '').trim(), 行: at }); return; }
    // 宣言を、プロパティ(CSS の変数と、sass と less の変数を含む)と値に分ける。
    const d = s.match(/^(--[^\s:]+|[$@][\w-]+|-?[A-Za-z][\w-]*)\s*:\s*([\s\S]*)$/);
    // 変数の名前は大文字と小文字を区別するので、変数のほかのプロパティだけを小文字にする。値から、値の種類を変えない !important などの印を除き、空白をそろえる。
    if (d && d[2].trim()) result.宣言.push({ プロパティ: d[1].startsWith('--') || /^[$@]/.test(d[1]) ? d[1] : d[1].toLowerCase(), 値: d[2].replace(/\s*!(important|default|global)\b/g, '').replace(/\s+/g, ' ').trim(), 行: at, セレクタ: current() });
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      buf += c;
      if (c === '\\') buf += src[++i] ?? '';
      else if (c === quote || c === '\n') quote = '';
    } else if (c === '"' || c === "'") {
      if (start === null) start = line;
      quote = c;
      buf += c;
    } else if (c === '(') { paren++; buf += c; }
    else if (c === ')') { paren = Math.max(0, paren - 1); buf += c; }
    else if (c === '{') {
      // 改行や字下げだけが違うセレクタを同じにするため、続く空白を 1 つにする。
      const sel = buf.trim().replace(/\s+/g, ' ');
      const full = sel.startsWith('@') ? current() : nest(current(), sel);
      if (!sel.startsWith('@')) result.クラス.push(...selectorClasses(full));
      stack.push(full);
      buf = '';
      start = null;
      paren = 0;
    } else if (c === '}') { flush(); stack.pop(); paren = 0; }
    else if (c === ';' && paren === 0) flush();
    else {
      // 文の行の番号を、空白を除いた最初の文字の行にする。
      if (start === null && !/\s/.test(c)) start = line;
      buf += c;
    }
    if (c === '\n') line++;
  }
  flush();
  result.クラス = [...new Set(result.クラス)];
  return result;
}

function main(argv) {
  const stop = (reason) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: css のファイルのパスを 1 つ渡して、もう一度実行する。\n`); return 2; };
  if (argv.length !== 1) return stop('parse-css.mjs の引数が 1 つでない。');
  let text;
  try { text = fs.readFileSync(argv[0], 'utf8'); } catch (e) { return stop(`${argv[0]} を読めない(${e.code ?? e.message})。`); }
  // 「//」のコメントは scss と less だけの書き方なので、拡張子で決める。
  process.stdout.write(JSON.stringify(parseCss(text, { lineComments: /\.(scss|less)$/i.test(argv[0]) })) + '\n');
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
    if (!(e instanceof AssetError)) throw e;
    process.stderr.write(`理由: ${e.reason}\nユーザーが次にすること: ${e.next}\n`);
    process.exitCode = 2;
  }
}
