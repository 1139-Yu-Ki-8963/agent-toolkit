#!/usr/bin/env node
// 目的: 切り替えの組み込み。AI が switch.json に書いた「ふだんのデータを読み込む式の根拠(file、line、quote)」から、点検用のデータの書き方、変数の名前、enabled の式、書き換えた全文を決めて一時フォルダの write/ に書き、元と比べて、変わった行が決まった行だけかを確かめる。
// 引数: --tmp <一時フォルダ> [--cwd <根拠の基準のフォルダ>]
// 読むもの: <一時フォルダ> の target.json、switch.json、values.json、confirmed-input.json と、書き換える元のファイルと assets/worst-case-switch.js
// 書くもの: <一時フォルダ> の write/ の書く中身、switch-plan.json、compare.json
// 終了コード: 0 は正常、1 は直せる記入の外れ(「外れ:」の行。2 回直しても外れたときは「進展なし:」の行も)、6 は決まらない、2 は中止か呼び出しの誤り(6 と 2 は、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す)
// 使い方: node make-switch.js --tmp <一時フォルダ> [--cwd <根拠のパスの基準のフォルダ(既定は今のフォルダ)>]
// 入力(一時フォルダ): target.json(read-target.js が書く。route、dataFile、project(「プロジェクトがある」か「プロジェクトがない」)、projectDir、componentName、entryFiles(入口の HTML のパスの一覧)、dataVar(任意))、confirmed-input.json(書く先のパス、対象のパス)、values.json(make-values.js が書いた点検用の値)、switch.json({ "edits": [{ file, line, quote }] }。形は references/switch.schema.json)。
//   edits の 1 件は、ふだんのデータを読み込む箇所の根拠とする。--window は、ふだんのデータの <script src> の行(入口の HTML の中。プロジェクトがないときは、対象のファイルの中のふだんのデータを定義する行)。--module と --json は、import の文を持つ行か、fetch( を持つ行。
// 出力(一時フォルダ): write/1-<点検用のデータのファイルの名前>、write/2- 以降の<書き換えたファイルの名前>(書き換えた全文)、switch-plan.json(書き方、変数の名前、enabled の式、ファイルごとのパスと変える箇所と書く中身のパスと比べた結果)、compare.json の「点検用のデータ」と「切り替えの組み込み」(write-switch-files.js が読む)。
// 構文の読み: import と export は es-module-lexer、入口の HTML の <script> は parse5(tool.js)で読む。読めないときは外れか中止にする。fetch の式と右辺の式は、文字列とコメントを飛ばす括弧の走査で読む。
// 標準出力: 書いた行。外れは `外れ: <JSON の道>: <理由>`、2 回直しても外れたときは、そのあとに `進展なし: switch を 2 回直しても外れた`、決まらないは `決まらない: <JSON の道>`(facts.js と同じ)。中止と決まらないは、標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行。
// 終了コードの詳しい意味: 0 は正常、1 は直せる記入の外れ(「外れ:」の行。外れた所だけ直して実行し直す。write/ と compare.json を書かない)か、2 回直しても外れた(「外れ:」の行と「進展なし:」の行)、2 は中止(切り替えを置く場所を決められない、点検用のデータを作れない、変わった行が決まった行だけでない)と呼び出しの誤り、6 は決まらないがある。関数 run の code は、直せる外れでも 0 のまま(終了コード 1 は main が決める)。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { checkFacts, finish, soften } = require('./facts.js');
const { lexer, parse5 } = require('./tool.js');

const SKILL_SCRIPTS = __dirname;
// 写す切り替えの JS は、スクリプトが出力に使う型なので、assets/ に置く。
const SWITCH_SRC = path.join(__dirname, '..', 'assets', 'worst-case-switch.js');
const HOST_EXPR = 'location.hostname === "localhost" || location.hostname === "127.0.0.1"';

class Stop extends Error {
  constructor(reason, next, artifacts) { super(reason); this.reason = reason; this.next = next; this.artifacts = artifacts || 'なし'; }
}

const PLACE_STOP_NEXT = 'ふだんのデータを読み込む箇所を 1 つにするか、`window.<名前>` に読める形(`var` か `window.<名前> =`)にしてから、もう一度実行する。';
const placeStop = (target, cause) => new Stop(target + ' に、切り替えを置く場所を決められない(' + cause + ')。', PLACE_STOP_NEXT);

// ---- 文字の走査(文字列とコメントを飛ばして、括弧の深さを数える) ----
function skipLiteral(text, i) {
  const c = text[i], n = text[i + 1];
  if (c === '/' && n === '/') { const e = text.indexOf('\n', i); return e < 0 ? text.length : e; }
  // コメントの中の括弧を数えないため。
  if (c === '/' && n === '*') { const e = text.indexOf('*/', i + 2); return e < 0 ? text.length : e + 2; }
  if (c === '"' || c === "'" || c === '`') {
    let j = i + 1;
    while (j < text.length && text[j] !== c) { if (text[j] === '\\') j++; j++; }
    return j + 1;
  }
  return i;
}
// open の位置の括弧に対応する閉じ括弧の位置を返す。
function matchClose(text, open) {
  let depth = 0;
  for (let i = open; i < text.length;) {
    const j = skipLiteral(text, i);
    if (j !== i) { i = j; continue; }
    const c = text[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) return i; }
    i++;
  }
  return -1;
}
// from から idx まで走査した位置の括弧の深さ。
function depthAt(text, from, idx) {
  let depth = 0;
  for (let i = from; i < idx;) {
    const j = skipLiteral(text, i);
    if (j !== i) { i = j; continue; }
    const c = text[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    i++;
  }
  return depth;
}
// 代入の右辺の式の終わり(含まない位置)。深さ 0 の「;」か、深さ 0 の行末か、</script> の手前。
function rhsEnd(text, start) {
  let depth = 0, lastSig = '';
  for (let i = start; i < text.length;) {
    const j = skipLiteral(text, i);
    if (j !== i) { lastSig = text[j - 1]; i = j; continue; }
    const c = text[i];
    if (depth === 0 && (c === ';' || text.startsWith('</script>', i))) return i;
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    if (c === '\n' && depth === 0) {
      // 次の行が演算子などで始まる続きの行かを見るため。
      const next = /^\s*(\S)/.exec(text.slice(i + 1));
      // 直前の文字も次の行の頭も演算子でないときだけ、式がその行で終わっているとするため。
      if (!/[+\-*/%&|?:,=<>(.]/.test(lastSig) && !(next && /[.?:+\-*/|&,]/.test(next[1]))) return i;
    }
    // 次の改行の判定で、空白でない直前の文字を使うため。
    if (!/\s/.test(c)) lastSig = c;
    i++;
  }
  return text.length;
}

// ---- 名前と式 ----
// 点検用のデータの変数の名前は、ふだんのデータの変数の名前(例: MEMBERS)に _WORST_CASE を付けた名前(例: MEMBERS_WORST_CASE)とする。ふだんのデータが変数の名前を持たないとき(「プロジェクトがない」を含む)は、ふだんのデータのファイルの名前(「プロジェクトがない」は部品の名前)の、英数字以外の文字を _ に替え、数字で始まるときは先頭に _ を追加した名前に、_WORST_CASE を付ける。この関数は、_WORST_CASE を付ける前の名前を作る。
// この文書の「プロジェクトがある」は、ふだんのデータを別のファイルに持つことを指し、「プロジェクトがない」は、ふだんのデータを対象のファイルの中に持つことを指す。package.json があるかどうかとは関係しない。
function nameFromFile(name) {
  // 識別子に使える文字だけにするため。
  const n = String(name).replace(/[^A-Za-z0-9]/g, '_');
  // 識別子が数字で始まらないようにするため。
  return /^[0-9]/.test(n) ? '_' + n : n;
}
// ふだんのデータのファイルの、最初のグローバルの定義(window.X =、var X、const X、let X)。
function firstDefinition(text) {
  // window への代入、var、const と let のグローバルの定義の形を 1 回で見分けるため。
  const m = /^(?:window\.([A-Za-z_$][\w$]*)\s*=|(var)\s+([A-Za-z_$][\w$]*)|(const|let)\s+([A-Za-z_$][\w$]*))/m.exec(text);
  if (!m) return null;
  if (m[1]) return { name: m[1], kind: 'window' };
  // グローバルの var は window の変数として読めるため。
  if (m[2]) return { name: m[3], kind: 'var' };
  // const と let は window の変数に読めないため。
  return { name: m[5], kind: m[4] };
}
// package.json から、<enabled の式> を決める。kind は 'plain'(素の script)か 'bundler'(import と fetch の書き換え)。
function enabledExpr(hasProject, pkg, kind) {
  if (!hasProject || !pkg) return 'true';
  const scripts = pkg.scripts || {};
  if (!scripts.dev && !scripts.start) return 'true';
  if (kind === 'plain') return HOST_EXPR;
  const deps = Object.assign({}, pkg.dependencies, pkg.devDependencies);
  if (deps.vite) return 'import.meta.env.DEV';
  if (['webpack', 'next', 'react-scripts', 'parcel'].some(k => deps[k])) return 'process.env.NODE_ENV !== "production"';
  return HOST_EXPR;
}
// 点検用のデータの書き方は、ふだんのデータの形で決める。
//   ふだんのデータのファイルが .json のとき: --json(sets の JSON を全文として書く。--name を付けない)。
//   export を持つモジュール(.mjs、.ts、.tsx、.jsx、export を持つ .js)のとき: --module(export const <変数の名前> = <sets>; を書く)。
//   それ以外のとき(グローバルの変数か window の変数を持つ .js のときと、プロジェクトがないとき): --window(window.<変数の名前> = <sets>; を書く)。
// hasModule は、ふだんのデータのファイルが import か export を持つか(hasModuleSyntax の結果。.js のときだけ見る)。
function dataForm(hasProject, dataFile, hasModule) {
  if (!hasProject) return '--window';
  const ext = path.extname(dataFile).toLowerCase();
  if (ext === '.json') return '--json';
  if (['.mjs', '.ts', '.tsx', '.jsx'].includes(ext)) return '--module';
  return hasModule ? '--module' : '--window';
}

// ---- 書き換えの適用と、変わった行の確かめ ----
function lineStarts(text) {
  const s = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') s.push(i + 1);
  return s;
}
function lineIndexOf(starts, off) {
  let k = 0;
  while (k + 1 < starts.length && starts[k + 1] <= off) k++;
  return k;
}
// edits: [{ start, end, text }](元の文字の位置)。start === end で行の頭の位置は、その行の前に text(改行で終わる)を追加する。
function applyEdits(text, edits) {
  // 後ろから適用して、前の書き換えの位置がずれないようにするため。
  const sorted = edits.slice().sort((a, b) => b.start - a.start);
  let out = text;
  for (const e of sorted) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}
// 元と書き換えた全文を行で突き合わせ、決まった行(書き換える範囲の行と、追加する位置)のほかが 1 行も変わっていないことを確かめる。外れたら Error を投げる。
function verifyEdits(orig, next, edits) {
  const o = orig.split('\n'), starts = lineStarts(orig);
  const draftList = new Map();
  for (const e of edits) {
    if (e.start === e.end && (e.start === 0 || orig[e.start - 1] === '\n') && e.text.endsWith('\n')) {
      const k = e.start === orig.length && starts[starts.length - 1] === orig.length ? o.length - 1 : lineIndexOf(starts, e.start);
      draftList.set('i' + k, { insert: e.text.slice(0, -1).split('\n') });
      continue;
    }
    const sl = lineIndexOf(starts, e.start), el = lineIndexOf(starts, Math.max(e.start, e.end - 1));
    const expected = (o[sl].slice(0, e.start - starts[sl]) + e.text + o[el].slice(e.end - starts[el])).split('\n');
    draftList.set('r' + sl, { to: el, expected });
  }
  const n = next.split('\n');
  let j = 0;
  const bad = (k, why) => { throw new Error('元の ' + (k + 1) + ' 行目の付近が決まった行と違う(' + why + ')'); };
  for (let k = 0; k < o.length;) {
    const ins = draftList.get('i' + k);
    if (ins) { for (const l of ins.insert) { if (n[j] !== l) bad(k, '追加した行が違う'); j++; } }
    const rep = draftList.get('r' + k);
    if (rep) {
      for (const l of rep.expected) { if (n[j] !== l) bad(k, '書き換えた行が違う'); j++; }
      k = rep.to + 1;
      continue;
    }
    if (n[j] !== o[k]) bad(k, '決まっていない行が変わった');
    j++; k++;
  }
  if (j !== n.length) throw new Error('書き換えた全文に、決まった行のほかの行がある');
}

// ---- 入力 ----
function readJson(p, what) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { throw new Error(what + ' を読めない(' + e.message.split('\n')[0] + ')'); }
}
const rel = (fromFile, toFile) => path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/');
const relImport = (fromFile, toFile) => { const r = rel(fromFile, toFile); return r.startsWith('.') ? r : './' + r; };
// 出力に載せるパスの形を揃えるため。
const disp = (cwd, p) => (path.isAbsolute(p) ? path.relative(cwd, p) : p.replace(/^\.\//, ''));

// es-module-lexer で import と export を読む。読めないときは Error を投げる。
async function lexModule(text) {
  const m = await lexer();
  try { const [imports, exports, , has] = m.parse(text); return { imports, exports, hasModule: Boolean(has) }; }
  catch (e) { throw new Error(' es-module-lexer で読めない(' + String(e.message).split('\n')[0] + ')'); }
}
async function hasModuleSyntax(text) { return (await lexModule(text)).hasModule; }

// parse5 で HTML の <script> を読む。戻り値: [{ src, type, startLine, endLine, startOffset, contentStart, contentEnd }](type は小文字にした type 属性の値で、なければ空文字。行は 1 から、位置は文字の位置)。
async function scriptsOf(html) {
  const p5 = await parse5();
  const doc = p5.parse(html, { sourceCodeLocationInfo: true });
  const out = [];
  const walk = n => {
    if (n.tagName === 'script' && n.sourceCodeLocation) {
      const l = n.sourceCodeLocation, a = (n.attrs || []).find(x => x.name === 'src'), ty = (n.attrs || []).find(x => x.name === 'type');
      out.push({ src: a ? a.value : null, type: ty ? ty.value.trim().toLowerCase() : '', startLine: l.startLine, endLine: l.endLine, startOffset: l.startOffset, contentStart: l.startTag.endOffset, contentEnd: l.endTag ? l.endTag.startOffset : l.endOffset });
    }
    for (const c of n.childNodes || []) walk(c);
    if (n.content) walk(n.content);
  };
  walk(doc);
  return out;
}

// ---- 1 件の書き換えの組み立て ----
// ctx: { cwd, dest(書く先のフォルダの絶対パス), switchPath, dataPath(点検用のデータのファイルの絶対パス), hasProject, enabled(関数 kind => 式), name, nameKind }
async function buildWindowProject(ev, text, ctx) {
  const lines = text.split('\n'), line = lines[ev.line - 1];
  const sc = (await scriptsOf(text)).find(s => s.src && s.startLine === ev.line);
  if (!sc) return { error: '<script src> の行でない(parse5 で、その行から始まる src を持つ <script> がない)' };
  // クエリと # を除いて読み込み先を比べるため。
  const base = path.basename(sc.src.split(/[?#]/)[0]);
  if (base !== path.basename(ctx.dataFile)) return { error: '<script src> が、ふだんのデータのファイル ' + path.basename(ctx.dataFile) + ' を指さない' };
  // 追加する行を同じ字下げで揃えるため。
  const indent = /^\s*/.exec(line)[0];
  const abs = path.resolve(ctx.cwd, ev.file);
  const N = ctx.name, E = ctx.enabled('plain');
  const added = [
    '<script src="' + rel(abs, ctx.switchPath) + '"></script>',
    '<script src="' + rel(abs, ctx.dataPath) + '"></script>',
    '<script>window.' + N + ' = worstCasePick(window.' + N + ', window.' + N + '_WORST_CASE, ' + E + ');</script>',
  ].map(l => indent + l).join('\n') + '\n';
  const starts = lineStarts(text);
  const at = ev.line < starts.length ? starts[ev.line] : text.length;
  return { edits: [{ start: at, end: at, text: at === text.length && !text.endsWith('\n') ? '\n' + added.slice(0, -1) : added }], change: '行 ' + ev.line + ' の <script src> の直後に、worst-case-switch.js と点検用のデータと worstCasePick の 3 行を追加する' };
}

// 根拠の行から始まる静的な import の文を、es-module-lexer の結果(importStart、importEnd、specifier、start)から取る。
async function parseImport(text, lineStart) {
  const lineEnd = text.indexOf('\n', lineStart) < 0 ? text.length : text.indexOf('\n', lineStart);
  let lex;
  try { lex = await lexModule(text); } catch (e) { return { error: 'import の文を' + e.message }; }
  const im = lex.imports.find(i => i.type === 'static' && i.importStart >= lineStart && i.importStart < lineEnd);
  if (!im) return { error: '根拠の行から始まる import の文がない(es-module-lexer が見つけた import の文の中にない)' };
  if (im.typeOnly) return { error: 'import type は書き換えない' };
  // import と from の間の、読み込む名前を調べるため。
  const m = /^import\s+([\s\S]*?)\s*from\s*$/.exec(text.slice(im.importStart, im.start - 1));
  if (!m) return { error: 'import の文が、import ... from "..." の形でない' };
  let end = im.importEnd;
  // セミコロンまで書き換えの範囲に入れるため。
  const semi = /^[ \t]*;/.exec(text.slice(end));
  if (semi) end += semi[0].length;
  return { start: im.importStart, end, clause: m[1], quote: text[im.start - 1], spec: im.specifier, attrs: text.slice(im.end + 1, im.importEnd) };
}

async function buildImport(ev, text, ctx, form) {
  const starts = lineStarts(text);
  const st = await parseImport(text, starts[ev.line - 1]);
  if (st.error) return { error: st.error };
  // 拡張子を除いた名前で比べ、別のファイルの import を根拠にしていないか確かめるため。
  if (path.basename(st.spec).replace(/\.[^.]+$/, '') !== path.basename(ctx.dataFile).replace(/\.[^.]+$/, '')) return { error: 'import の読み込み先が、ふだんのデータのファイル ' + path.basename(ctx.dataFile) + ' でない' };
  const clause = st.clause.trim();
  let nameImported, binding, normalClause, worstClause;
  const q = st.quote;
  // 既定の import の書き換えを分けるため。
  const d = /^([A-Za-z_$][\w$]*)$/.exec(clause);
  // 名前付きの import の書き換えを分けるため。
  const nm = /^\{([^}]*)\}$/.exec(clause);
  if (d) {
    nameImported = binding = d[1];
    normalClause = d[1] + '_NORMAL';
    worstClause = form === '--json' ? d[1] + '_WORST_CASE' : '{ ' + d[1] + '_WORST_CASE }';
  } else if (nm) {
    // 「a as b」の形の名前も扱うため。
    const specs = nm[1].split(',').map(s => s.trim()).filter(Boolean).map(s => { const a = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(s); return a ? { imported: a[1], binding: a[2] || a[1], raw: s } : null; });
    if (specs.some(s => !s)) return { error: '名前付きの import の中身を読めない' };
    const pick = specs.length === 1 ? specs[0] : specs.find(s => s.imported === ctx.dataVar) || null;
    if (!pick) return { error: 'import の名前が 2 つ以上あり、ふだんのデータの変数を決められない' };
    nameImported = pick.imported; binding = pick.binding;
    normalClause = '{ ' + specs.map(s => (s === pick ? s.imported + ' as ' + binding + '_NORMAL' : s.raw)).join(', ') + ' }';
    worstClause = form === '--json' ? nameImported + '_WORST_CASE' : '{ ' + nameImported + '_WORST_CASE }';
  } else return { error: 'import の中身が、既定の import か名前付きの import でない' };
  // 追加する行を同じ字下げで揃えるため。
  const indent = /^\s*/.exec(text.slice(starts[ev.line - 1]))[0];
  const semi = ';';
  const E = ctx.enabled('bundler');
  const swPath = relImport(path.resolve(ctx.cwd, ev.file), ctx.switchPath);
  const dtPath = relImport(path.resolve(ctx.cwd, ev.file), ctx.dataPath);
  const newText = [
    'import ' + q + swPath + q + semi,
    'import ' + normalClause + ' from ' + q + st.spec + q + st.attrs + semi,
    'import ' + worstClause + ' from ' + q + dtPath + q + (form === '--json' ? st.attrs : '') + semi,
    'const ' + binding + ' = worstCasePick(' + binding + '_NORMAL, ' + nameImported + '_WORST_CASE, ' + E + ');',
  ].join('\n' + indent);
  return { edits: [{ start: st.start, end: st.end, text: newText }], dataName: nameImported, change: '行 ' + ev.line + ' の import の文 1 つを、4 行(worst-case-switch.js の import、元の import の名前を _NORMAL に替えたもの、点検用のデータの import、worstCasePick の定義)に替える' };
}

async function buildFetch(ev, text, ctx, isModule, entries) {
  const starts = lineStarts(text);
  const ls = starts[ev.line - 1];
  const idx = text.indexOf('fetch(', ls);
  const le = text.indexOf('\n', ls) < 0 ? text.length : text.indexOf('\n', ls);
  if (idx < 0 || idx >= le) return { error: '行に fetch( がない' };
  const open = idx + 'fetch'.length;
  const close = matchClose(text, open);
  if (close < 0) return { error: 'fetch の括弧が閉じない' };
  const U = text.slice(open + 1, close).trim();
  if (depthAt(U, 0, U.length) !== 0 || hasTopLevelComma(U)) return { error: 'fetch の引数が、URL の式 1 つでない' };
  const abs = path.resolve(ctx.cwd, ev.file);
  // HTML の中の fetch は、全文を JavaScript として読まず、parse5 で fetch を持つ <script> を探し、その type が module かどうかで書き方を決める。
  let host = null;
  if (isHtml(abs)) {
    host = (await scriptsOf(text)).find(s => s.contentStart <= idx && idx < s.contentEnd);
    if (!host) return { error: 'fetch が <script> の中にない(parse5)' };
    if (host.type === 'module') isModule = true;
    // type がないか JavaScript の MIME の型の script だけを、module でない script として扱うため。
    else if (host.type === '' || /^(text|application)\/(x-)?(java|ecma)script$/.test(host.type)) isModule = false;
    else return { error: 'fetch を持つ <script> の type「' + host.type + '」が、module でも JavaScript でもない' };
  }
  const E = ctx.enabled(isModule ? 'bundler' : 'plain');
  const expr = 'fetch(' + U + ').then(function (r) { worstCasePick(r, null, ' + E + '); if (window.worstCaseState === null || window.worstCaseState === "sample" || !(' + E + ')) { return r; } return fetch(worstCaseUrl(' + U + ')).then(function (w) { return w.json(); }).then(function (sets) { return new Response(JSON.stringify(sets[window.worstCaseState])); }); })';
  const edits = [{ start: idx, end: close + 1, text: expr }];
  const extra = [];
  if (isModule && host) {
    // type="module" の <script> の中身の先頭に、import を 1 行追加する。
    const q = '"';
    const nl = text[host.contentStart] === '\n';
    const at = host.contentStart + (nl ? 1 : 0);
    // 追加する import の行を、script の中身の最初の行と同じ字下げにするため。
    const indent = nl ? /^[ \t]*/.exec(text.slice(at))[0] : '';
    extra.push({ file: abs, edit: { start: at, end: at, text: indent + 'import ' + q + relImport(abs, ctx.switchPath) + q + ';\n' } });
  } else if (isModule) {
    const q = '"';
    extra.push({ file: abs, edit: { start: 0, end: 0, text: 'import ' + q + relImport(abs, ctx.switchPath) + q + ';\n' } });
  } else if (host) {
    const at = starts[host.startLine - 1];
    // 切り替えのスクリプトを同じ字下げで読み込み、worstCasePick を使えるようにするため。
    edits.push({ start: at, end: at, text: /^[ \t]*/.exec(text.slice(at))[0] + '<script src="' + rel(abs, ctx.switchPath) + '"></script>\n' });
  } else {
    let found = null;
    for (const entry of entries) {
      let html; try { html = fs.readFileSync(entry, 'utf8'); } catch (e) { continue; }
      const hs = lineStarts(html);
      // クエリと # を除いた名前で、読み込む入口を特定するため。
      const hit = (await scriptsOf(html)).find(s => s.src && path.basename(s.src.split(/[?#]/)[0]) === path.basename(abs));
      // 最初に見つかった入口だけを使い、追加する行をその行の字下げに揃えるため。
      if (hit) { const at = hs[hit.startLine - 1]; found = { entry, at, indent: /^\s*/.exec(html.slice(at))[0] }; break; }
    }
    if (!found) return { error: 'fetch を持つファイルを読み込む入口の <script src> が見つからない' };
    extra.push({ file: found.entry, edit: { start: found.at, end: found.at, text: found.indent + '<script src="' + rel(found.entry, ctx.switchPath) + '"></script>\n' }, html: true });
  }
  return { edits, extra, change: '行 ' + ev.line + ' の fetch の式 1 つを、点検用のデータを読む式に替える' + (isModule ? '。先頭に worst-case-switch.js の import を 1 行追加する' : '。読み込む <script src> の直前に worst-case-switch.js の script を 1 行追加する') };
}
// 拡張子 .htm と .html を大文字小文字によらず HTML のファイルとするため。
function isHtml(abs) { return /\.html?$/i.test(abs); }
function hasTopLevelComma(s) {
  let depth = 0;
  for (let i = 0; i < s.length;) {
    const j = skipLiteral(s, i);
    if (j !== i) { i = j; continue; }
    const c = s[i];
    if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === ',' && depth === 0) return true;
    i++;
  }
  return false;
}

async function buildNoProject(ev, text, ctx) {
  const starts = lineStarts(text);
  const ls = starts[ev.line - 1];
  const le = text.indexOf('\n', ls) < 0 ? text.length : text.indexOf('\n', ls);
  const lineText = text.slice(ls, le);
  const def = firstDefinition(lineText.trim());
  if (!def) return { error: '行が window.<名前> =、var、const、let のどれかの定義の行でない' };
  // 行の最初の空白でない文字の位置で、どの script の中かを調べるため。
  const pos = ls + lineText.search(/\S/);
  const host = (await scriptsOf(text)).find(s => s.contentStart <= pos && pos < s.contentEnd);
  if (!host) return { error: '行が <script> の中にない(parse5)' };
  const openTag = host.startOffset, closeTag = host.contentEnd, contentStart = host.contentStart;
  const global = depthAt(text, contentStart, pos) === 0;
  const N = def.name;
  const swRel = path.basename(ctx.switchPath), dtRel = path.basename(ctx.dataPath);
  const E = 'true';
  if (def.kind === 'window' || (def.kind === 'var' && global)) {
    const tagLine = lineIndexOf(starts, closeTag);
    const at = tagLine + 1 < starts.length ? starts[tagLine + 1] : text.length;
    // 追加する行を同じ字下げで揃えるため。
    const indent = /^\s*/.exec(text.slice(starts[tagLine]))[0];
    const added = ['<script src="' + swRel + '"></script>', '<script src="' + dtRel + '"></script>', '<script>window.' + N + ' = worstCasePick(window.' + N + ', window.' + N + '_WORST_CASE, ' + E + ');</script>'].map(l => indent + l).join('\n') + '\n';
    return { edits: [{ start: at, end: at, text: added }], dataName: N, change: '行 ' + (lineIndexOf(starts, closeTag) + 1) + ' の </script> の直後に、worst-case-switch.js と点検用のデータと worstCasePick の 3 行を追加する' };
  }
  // const、let、関数の中の変数: 定義の右辺の式 1 つを worstCasePick(...) に替える。
  const eq = text.indexOf('=', text.indexOf(def.name, pos) + def.name.length);
  if (eq < 0 || eq >= closeTag) return { error: '定義の右辺の式がない' };
  let rs = eq + 1;
  // 空白を飛ばして式の先頭を決めるため。
  while (/\s/.test(text[rs])) rs++;
  const re = Math.min(rhsEnd(text, rs), closeTag);
  // 末尾の空白を除いて worstCasePick の引数に使うため。
  const rhs = text.slice(rs, re).replace(/\s+$/, '');
  if (!rhs) return { error: '定義の右辺の式がない' };
  const tagStartLine = lineIndexOf(starts, openTag);
  // 追加する行を同じ字下げで揃えるため。
  const indent = /^\s*/.exec(text.slice(starts[tagStartLine]))[0];
  return {
    edits: [
      { start: starts[tagStartLine], end: starts[tagStartLine], text: ['<script src="' + swRel + '"></script>', '<script src="' + dtRel + '"></script>'].map(l => indent + l).join('\n') + '\n' },
      { start: rs, end: rs + rhs.length, text: 'worstCasePick(' + rhs + ', window.' + N + '_WORST_CASE, ' + E + ')' },
    ],
    dataName: N,
    change: '行 ' + ev.line + ' の定義の右辺の式 1 つを worstCasePick(...) に替え、その <script> の直前に worst-case-switch.js と点検用のデータの script を 2 行追加する',
  };
}

// ---- 全体 ----
function compareResult(content, dest) {
  let st;
  try { st = fs.statSync(dest); } catch (e) { if (e.code === 'ENOENT') return 'なし'; throw e; }
  if (!st.isFile()) throw new Error('書く先がファイルでない: ' + dest);
  return Buffer.from(content).equals(fs.readFileSync(dest)) ? '同じ' : '違う';
}

async function run(opts) {
  const { tmp } = opts;
  const cwd = opts.cwd || process.cwd();
  const out = [];
  const target = readJson(path.join(tmp, 'target.json'), 'target.json');
  const ci = readJson(path.join(tmp, 'confirmed-input.json'), 'confirmed-input.json');
  if (target.route !== 'ブラウザ側') throw new Error('点検の道が「ブラウザ側」でない(' + target.route + ')');
  const destDisp = ci['書く先のパス'];
  if (!destDisp || destDisp === 'なし') throw new Error('confirmed-input.json の「書く先のパス」がない');
  const targetPathDisp = ci['対象のパス'];
  const swPath = path.join(path.resolve(cwd, destDisp), 'worst-case-switch.js');
  const sw = readJson(path.join(tmp, 'switch.json'), 'switch.json');

  // 記入の確かめ(形、根拠、そのほかの確かめ。外れの回数は facts.js が数える)
  const hasProject = target.project === 'プロジェクトがある';
  const dataFileAbs = hasProject && target.dataFile ? path.resolve(cwd, target.dataFile) : null;
  const dataText = dataFileAbs ? fs.readFileSync(dataFileAbs, 'utf8') : '';
  let dataHasModule = false;
  if (dataFileAbs && path.extname(dataFileAbs).toLowerCase() === '.js') {
    try { dataHasModule = await hasModuleSyntax(dataText); } catch (e) { throw placeStop(targetPathDisp, 'ふだんのデータのファイル ' + target.dataFile + ' を' + e.message); }
  }
  const form = dataForm(hasProject, dataFileAbs || '', dataHasModule);
  const result = checkFacts('switch', sw, { baseDir: cwd });
  // 外れの回数を数える finish は、確かめがすべて終わってから 1 回だけ呼ぶ。記入が形か根拠で外れたときは、組み立てに進めないので、ここで 1 回呼んで返す。
  // 外れと進展がないときは、終了コード 0 と頭の語の行で返す(soften)。
  if (!result.ok) { const early = soften(finish('switch', result, tmp)); return { code: early.code, out: early.lines }; }
  if (form !== '--window' && sw.edits.length > 1) throw placeStop(targetPathDisp, 'ふだんのデータを読み込む文が ' + sw.edits.length + ' か所ある(' + [...new Set(sw.edits.map(e => e.file))].join('、') + ')');

  const component = target.componentName;
  const dataBase = dataFileAbs ? path.basename(dataFileAbs, path.extname(dataFileAbs)) : component;
  const dataExt = dataFileAbs ? path.extname(dataFileAbs) : '.js';
  const dataPath = path.join(path.resolve(cwd, destDisp), hasProject ? dataBase + '.worst-case' + dataExt : component + '.worst-case.js');
  let pkg = null;
  if (hasProject && target.projectDir) { try { pkg = JSON.parse(fs.readFileSync(path.join(path.resolve(cwd, target.projectDir), 'package.json'), 'utf8')); } catch (e) { pkg = null; } }
  const enabled = kind => enabledExpr(hasProject, pkg, kind);
  const entries = (target.entryFiles || []).map(p => path.resolve(cwd, p));

  // 変数の名前と書き方
  let name = null, dataVar = null;
  if (form === '--window' && hasProject) {
    const def = firstDefinition(dataText);
    if (def && (def.kind === 'const' || def.kind === 'let')) throw placeStop(targetPathDisp, 'ふだんのデータが `' + def.kind + '` で、`window.' + def.name + '` に読めない');
    name = def ? def.name : nameFromFile(dataBase);
  } else if (form === '--module') {
    dataVar = target.dataVar || null;
    if (!dataVar) { try { const ex = (await lexModule(dataText)).exports.find(e => e.name !== 'default'); dataVar = ex ? ex.name : null; } catch (e) { dataVar = null; } }
  }
  const ctx = { cwd, dataFile: dataFileAbs || '', dest: path.resolve(cwd, destDisp), switchPath: swPath, dataPath, hasProject, enabled, name, dataVar };

  // 書き換えの組み立て
  const files = new Map(); // 絶対パス -> { orig, edits, changes, outPath }
  const getFile = abs => { if (!files.has(abs)) files.set(abs, { orig: fs.readFileSync(abs, 'utf8'), edits: [], changes: [] }); return files.get(abs); };
  const mism = [];
  let dataName = name;
  if (!hasProject) {
    if (sw.edits.length > 1) throw placeStop(targetPathDisp, '定義の右辺の式が ' + sw.edits.length + ' か所ある');
    const ev = sw.edits[0], abs = path.resolve(cwd, ev.file);
    const f = getFile(abs);
    const r = await buildNoProject(ev, f.orig, ctx);
    if (r.error) mism.push({ path: 'edits[0].quote', reason: r.error });
    else { f.edits.push(...r.edits); f.changes.push(r.change); dataName = r.dataName; f.newPath = path.join(path.resolve(cwd, destDisp), component + '.worst-case.html'); }
  } else if (form === '--window') {
    for (const [i, ev] of sw.edits.entries()) {
      const abs = path.resolve(cwd, ev.file), f = getFile(abs);
      const r = await buildWindowProject(ev, f.orig, ctx);
      if (r.error) mism.push({ path: 'edits[' + i + '].quote', reason: r.error });
      else { f.edits.push(...r.edits); f.changes.push(r.change); }
    }
  } else {
    const ev = sw.edits[0], abs = path.resolve(cwd, ev.file), f = getFile(abs);
    const lineText = f.orig.split('\n')[ev.line - 1];
    // 根拠の行と引用の両方が fetch を呼ぶときだけ、URL を変える書き方にするため。
    const isFetch = /fetch\(/.test(lineText) && /fetch\(/.test(ev.quote);
    if (form === '--module' && isFetch) mism.push({ path: 'edits[0].quote', reason: '--module は import の文の行を書く' });
    else {
      let r;
      if (isFetch) {
        let isModule = null;
        // HTML は全文を JavaScript として読まない(buildFetch が parse5 で <script> の type を見る)。
        if (!isHtml(abs)) { try { isModule = await hasModuleSyntax(f.orig); } catch (e) { isModule = e; } }
        r = isModule instanceof Error ? { error: 'fetch を持つファイルを' + isModule.message } : await buildFetch(ev, f.orig, ctx, isModule, entries);
      }
      else r = await buildImport(ev, f.orig, ctx, form);
      if (r.error) mism.push({ path: 'edits[0].quote', reason: r.error });
      else {
        f.edits.push(...r.edits); f.changes.push(r.change);
        if (r.dataName && form === '--module') dataName = r.dataName;
        for (const x of r.extra || []) { const g = x.file === abs ? f : getFile(x.file); g.edits.push(x.edit); g.changes.push(x.html ? '読み込む <script src> の直前に、worst-case-switch.js の script を 1 行追加する' : '先頭に worst-case-switch.js の import を 1 行追加する'); }
      }
    }
  }
  // 組み立ての確かめ(引用の行が決まった形の行か)が終わった。外れがあればその外れで、なければ合格として、finish を 1 回だけ呼ぶ。
  const fin = finish('switch', mism.length ? { violations: mism, undecided: [] } : result, tmp);
  if (fin.code !== 0) { const soft = soften(fin); return { code: soft.code, out: soft.lines }; }

  // 点検用のデータのファイル(make-values.js --data)
  const writeDir = path.join(tmp, 'write');
  fs.mkdirSync(writeDir, { recursive: true });
  const dataWrite = path.join(writeDir, '1-' + path.basename(dataPath));
  const mv = ['--data', path.join(tmp, 'values.json'), dataWrite, form];
  if (form !== '--json') mv.push('--name', (dataName || nameFromFile(dataBase)) + '_WORST_CASE');
  const sp = spawnSync(process.execPath, [path.join(SKILL_SCRIPTS, 'make-values.js'), ...mv], { encoding: 'utf8' });
  if (sp.status !== 0) throw new Stop('点検用のデータのファイルを作れない(' + (sp.stderr || '').split('\n')[0] + ')。', '標準エラーの理由を確かめてから、もう一度実行する。');

  // 書き換えた全文と、元との比べ
  const draftList = [];
  // 点検用のデータの 1 の次の番号から付けるため。
  let seq = 2;
  const compare = { '点検用のデータ': [], '切り替えの組み込み': [] };
  const push = (output, item) => { draftList.push(Object.assign({ output }, item)); const { existing, ...row } = item; compare[output].push(row); };
  push('点検用のデータ', { path: disp(cwd, path.relative(cwd, dataPath)), writePath: dataWrite, existing: fs.existsSync(dataPath) ? '既存' : '新規', change: '新しく書く', result: compareResult(fs.readFileSync(dataWrite), dataPath) });
  push('切り替えの組み込み', { path: disp(cwd, path.relative(cwd, swPath)), writePath: SWITCH_SRC, existing: fs.existsSync(swPath) ? '既存' : '新規', change: 'worst-case-switch.js の写し', result: compareResult(fs.readFileSync(SWITCH_SRC), swPath) });
  for (const [abs, f] of files) {
    if (!f.edits.length) continue;
    const next = applyEdits(f.orig, f.edits);
    try { verifyEdits(f.orig, next, f.edits); }
    catch (e) { throw new Stop('書き換えた全文で、決まった行のほかが変わった(' + e.message + ')。', '切り替えの組み込みの決まりと対象のファイルを確かめてから、もう一度実行する。'); }
    const destPath = f.newPath || abs;
    const w = path.join(writeDir, seq++ + '-' + path.basename(destPath));
    fs.writeFileSync(w, next);
    push('切り替えの組み込み', Object.assign({ path: disp(cwd, path.relative(cwd, destPath)), writePath: w, existing: fs.existsSync(destPath) ? '既存' : '新規', change: f.changes.join('。'), result: compareResult(next, destPath) }, f.newPath ? { copyOf: disp(cwd, path.relative(cwd, abs)) } : { edits: f.edits.map(e => ({ 前: f.orig.slice(e.start, e.end), 後: e.text })) }));
  }
  const summary = { form: form.slice(2), name: form === '--json' ? null : (dataName || nameFromFile(dataBase)) + '_WORST_CASE', enabled: enabled(form === '--window' ? 'plain' : 'bundler'), files: draftList };
  fs.writeFileSync(path.join(tmp, 'switch-plan.json'), JSON.stringify(summary, null, 2) + '\n');
  let cmp = {};
  try { cmp = JSON.parse(fs.readFileSync(path.join(tmp, 'compare.json'), 'utf8')); } catch (e) { cmp = {}; }
  Object.assign(cmp, compare);
  fs.writeFileSync(path.join(tmp, 'compare.json'), JSON.stringify(cmp, null, 2) + '\n');
  for (const p of draftList) out.push('書いた: ' + p.writePath + '(' + p.path + '、' + p.change + '、比べた結果: ' + p.result + ')');
  out.push('書き方: ' + form + '、変数の名前: ' + (summary.name || 'なし') + '、enabled の式: ' + summary.enabled);
  return { code: 0, out };
}

const UNDECIDED_NEXT = 'その行が挙げた根拠を、対象のファイルと「切り替えの組み込み方」の章で確かめて書き直してから、もう一度実行する。';

async function main(argv) {
  const ti = argv.indexOf('--tmp'), ci = argv.indexOf('--cwd');
  if (ti < 0 || !argv[ti + 1] || (ci >= 0 && !argv[ci + 1])) { process.stderr.write('使い方: node make-switch.js --tmp <一時フォルダ> [--cwd <基準のフォルダ>]\n理由: make-switch.js の引数の形が違う。\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n'); return 2; }
  const tmp = argv[ti + 1];
  try {
    const r = await run({ tmp, cwd: ci >= 0 ? argv[ci + 1] : undefined });
    if (r.out.length) process.stdout.write(r.out.join('\n') + '\n');
    // 直せる外れは、[AI] の step がやり直しの step へ進めるように、終了コード 1 で返す。
    if (r.code === 0 && r.out.some(l => l.startsWith('外れ: '))) return 1;
    // 決まらないは中止なので、中止の表示に写す理由とユーザーが次にすることを標準エラーに出す。
    if (r.code === 6) {
      const u = r.out.find(l => l.startsWith('決まらない: ')) || '決まらない: switch';
      process.stderr.write('理由: ' + u + '\nユーザーが次にすること: ' + UNDECIDED_NEXT + '\n');
    }
    return r.code;
  } catch (e) {
    if (e instanceof Stop) {
      process.stderr.write('理由: ' + e.reason + '\nユーザーが次にすること: ' + e.next + '\n');
      return 2;
    }
    process.stderr.write('理由: 切り替えの組み込みの案を作れない(' + String(e.message).split('\n')[0] + ')。\nユーザーが次にすること: 標準エラーの理由を確かめてから、もう一度実行する。\n');
    return 2;
  }
}

if (require.main === module) main(process.argv.slice(2)).then(c => process.exit(c));
module.exports = { run, enabledExpr, dataForm, firstDefinition, nameFromFile, applyEdits, verifyEdits, rhsEnd, matchClose, parseImport, scriptsOf };
