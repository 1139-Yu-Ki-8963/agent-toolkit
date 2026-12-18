#!/usr/bin/env node
// 目的: step 3-1 が使う部品として、css、scss、less の文を、宣言(プロパティ、値、行、セレクタ)、読み込み(@import)、定義するクラス、変数の定義、クラスの名前で値を書く指令の文(適用)に分ける
// 引数: "<css か scss か less のファイルのパス>"
// 読むもの: <css か scss か less のファイルのパス>、assets/画面のファイルの書き方.json(project-files.mjs 経由。クラスの名前で値を書く CSS の指令)
// 書くもの: なし(標準出力に {"宣言", "読み込み", "クラス", "適用"} の 1 行の JSON)
// 終了コード: 0 は分けた。2 は呼び出しの誤りか、ファイルを読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NOTATION } from './project-files.mjs';

const DIRECTIVES = NOTATION['クラスの名前で値を書く CSS の指令'];
const blank = (s) => s.replace(/[^\n]/g, ' ');

// コメントを、行と位置を変えないように空白にする。文字列の中は残す。lineComments は scss と less の「//」のコメント。
export function blankCssComments(text, lineComments = false) {
  const re = lineComments ? /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|url\(\s*[^)"'\n]*\))|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*/g : /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?(?:\*\/|$)/g;
  return text.replace(re, (m, keep) => (keep ? m : blank(m)));
}

export function selectorClasses(selector) {
  const out = [];
  const bare = selector.replace(/\[[^\]=]*=[^\]]*\]/g, ' ').replace(/"[^"]*"|'[^']*'/g, ' ');
  for (const m of bare.matchAll(/\.((?:\\.|[A-Za-z_-]|[^\x00-\x7f])(?:\\.|[A-Za-z0-9_-]|[^\x00-\x7f])*)/g)) out.push(m[1].replace(/\\(.)/g, '$1'));
  return out;
}

const nest = (parent, child) => {
  if (!child.includes('&') || !parent) return child;
  return child.split(',').flatMap((c) => parent.split(',').map((p) => c.trim().replace(/&/g, p.trim()))).join(', ');
};

// text は CSS の文。firstLine は、text の 1 行目がファイルの何行目か。selector は、宣言だけの文(style 属性)のセレクタ。
export function parseCss(text, { firstLine = 1, lineComments = false, selector = '' } = {}) {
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
    const imp = s.match(/^@(?:import|use|forward)\s+(.+)$/s);
    if (imp) {
      for (const m of imp[1].matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)|["']([^"']+)["']/g)) result.読み込み.push({ 先: m[1] ?? m[2], 行: at });
      return;
    }
    // クラスの名前で値を書く指令(設定の JSON)で始まる文は、宣言にせず、指令と値を分ける。指令の後ろの「:」も除く。
    const directive = DIRECTIVES.find((x) => s.startsWith(x) && /[\s:]/.test(s[x.length] ?? ''));
    if (directive) { result.適用.push({ 指令: directive, 値: s.slice(directive.length).replace(/^\s*:?/, '').trim(), 行: at }); return; }
    const d = s.match(/^(--[^\s:]+|[$@][\w-]+|-?[A-Za-z][\w-]*)\s*:\s*([\s\S]*)$/);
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
  process.stdout.write(JSON.stringify(parseCss(text, { lineComments: /\.(scss|less)$/i.test(argv[0]) })) + '\n');
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
