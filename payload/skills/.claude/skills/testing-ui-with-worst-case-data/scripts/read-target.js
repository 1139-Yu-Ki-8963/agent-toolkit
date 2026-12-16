#!/usr/bin/env node
// 目的: 対象のファイルを集め、読み込み先をたどり、準備の一式を探し、AI に聞く 3 種類の問い(Q1、Q2、Q3)を作り、答えから点検の道を決める。 対象の集め(--collect)は step 3-1 が実行し、答えの決め(--decide)は decide-target.js が子のプロセスで実行する。どちらも同じ対象のファイルの読み方(構文の読みと準備の一式の見分け)を共有するので、1 本で受け持つ。
// 引数: --collect --tmp <一時フォルダ> [--cwd <作業フォルダ>] か、--decide --tmp <一時フォルダ> [--cwd <作業フォルダ>]
// 読むもの: <一時フォルダ> の confirmed-request.json、target-answers.json、target-fix.json と、対象のファイルと読み込み先、準備の一式、assets/e2e-layout.json の legacy
// 書くもの: <一時フォルダ> の target-scan.json、target-questions.json、target.json
// 終了コード: 0 は正常か、--decide の直せる外れ(「外れ:」の行)か、進展がない(「進展なし:」の行)か、調べて合わせるへの回し(「回す: 調べて合わせる」の行)、2 は中止(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)か呼び出しの誤り、3 は決まらない
// 使い方:
//   node read-target.js --collect <confirmed-request.json> --tmp <一時フォルダ> [--root <作業フォルダ>]
//     対象のファイルを集め(テストのフォルダ、.test. と .spec. のファイルを除く。100 件まで。シンボリックリンクのフォルダとファイルはリンク先をたどり、実体のパスが同じフォルダは 1 回だけたどる。サーバーのコードと準備の一式を探すときも同じ)、<script src>、import、export、動的 import、require、fetch の固定の文字列の読み込み先をたどり、
//     入口、パッケージの名前、API の候補、API の呼び出しの部品(api.members.list(...) の先)の道筋の文字、準備の一式、ログインの状態のファイルを調べて、<一時フォルダ>/target-scan.json と <一時フォルダ>/target-questions.json を書く。
//   node read-target.js --decide --tmp <一時フォルダ> [--root <作業フォルダ>]
//     <一時フォルダ>/target-answers.json(実行者が target-questions.json の問いに書いた答え)を確かめ、点検の道、ふだんのデータのファイル、部品の名前などを決めて、<一時フォルダ>/target.json を書く。
// 入力: confirmed-request.json(read-request.js が書く形。項目 target、writeTo、devUrl、range。「ない」と「なし」は、依頼の文にないこと。range が「点検用のデータと切り替えだけ」のとき、作る範囲はそれ)。
//   target-answers.json の形: { "answers": [ { "id": "q1-1", "answer": "はい"|"いいえ"|"決まらない", "evidence": { "file", "line", "quote" } } ] }
//   「はい」の答えは evidence(ファイル、行、その行の文字そのまま 4 文字以上)を持つ。問いの id は target-questions.json の questions の id。
// 出力: 標準出力に書いたファイルの名前か、外れた所(`外れ: <JSON の道>: <理由>`)か、中止の 3 行(理由、ユーザーが次にすること、中止までの成果物)。
// target.json の欄: route("ブラウザ側"|"DB"|"API")、dataFile、dataVar(データの変数の名前。JSON のときと、ないときは null)、project、projectDir、repoRoot、componentName、entryFiles、e2eTestDirs、kitDir、kitLayout("新しい形"|"前の形"|null)、kitMigrate(前の形の一式を新しい形へ移す手順 [{ from, to }])、reportsDir(崩れのレポートを書く e2e/ の reports/。一式があればその reports/、なければ <repoRoot か projectDir>/e2e/reports)、screensDir(DB の道だけ。<一式>/screens/<部品の名前>)、apiPath、storageStatePath、targetFiles、tracedFiles、readFiles、serverTemplateFiles、serverCode、serverScripts、packages、
//   measure({ url、page、root、db、api、storageState、file、width、maxWidth、scope、worstCaseHtml、base のうち使うものだけ。パスは絶対パス。measure-breaks.js --config-from の入力と同じ名前。scope は依頼の「点検する範囲」。
//     ブラウザ側で、プロジェクトがなく、開発サーバーの URL がないときは、page を書かず、worstCaseHtml(<部品の名前>.worst-case.html)と base(作業フォルダの絶対パス)と root(元のページを配るフォルダ)を書く。書く先のパスは confirmed-input.json に入るので、--config-from が page を決める })。
//   DB の道で、画面に値を渡すサーバー側のスクリプトを自分で見つけられないときだけ、<一時フォルダ>/target-fix.json(調べて合わせるサブエージェントが書く記入。形: { "serverScripts": [ { "file", "line", "quote" } ] }。
//   file は作業フォルダからの相対パスで、サーバーの言語のファイル。quote は、その行の文字そのまま 4 文字以上で、画面の行を返す経路か問い合わせの行)を確かめ、そのファイルをサーバー側のスクリプトにする。
// 終了コード: 0 は正常か、答えが確かめに外れた(「外れ:」の行。target.json を書かない)か、2 回直しても外れた(「外れ:」の行のあとに「進展なし:」の行。target.json を書かない)か、
//   調べて合わせるに回す(アプリの作りの違いで、サーバー側のスクリプトを見つけられないときか、target-fix.json が確かめに外れたとき。「回す: 調べて合わせる」と「理由:」の行と、外れの行を出す。target.json を書かない)、
//   2 は中止(中止の 3 行を標準出力に出す)か呼び出しの誤り、3 は答えに「決まらない」がある(「決まらない: <場所>」を出す)。
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');


// ツールは scripts/tool.js(parse5 と es-module-lexer を、入れた版で読む)から受け取る。
const { parse5: loadParse5, lexer: loadLexer } = require('./tool.js');
const { e2ePath } = require('./e2e-path.js');

class Abort extends Error {
  constructor(reason, next) { super(reason); this.reason = reason; this.next = next; }
}
const abort = (reason, next) => { throw new Abort(reason, next); };
// 調べて合わせるに回す止まり方。アプリの作りの違いで、スクリプトが値を決められないが、調べて合わせるサブエージェントが記入を書けば決められるときに使う。
class Route extends Error {
  constructor(reason, lines) { super(reason); this.reason = reason; this.lines = lines || []; }
}
const route = (reason, lines) => { throw new Route(reason, lines); };

// 対象が大きすぎて読み切れない場合に、100 件を超えたら中止するため。
const MAX_FILES = 100;
const SKIP_DIRS = new Set(['node_modules', '.git']);
const KIT_SKIP_DIRS = new Set(['node_modules', '.git', '.e2e', '.tools', '.npm-cache', 'dist', 'build', '.next']);
const TEST_DIRS = new Set(['test', 'tests', '__tests__']);
const SERVER_SKIP_DIRS = new Set(['node_modules', '.git', '.e2e', 'venv', '.venv', 'site-packages']);
// ログインの情報や seed を持ちうるファイルをサーバーのコードの候補に入れず、パスワードを読む道を作らないため。
const SECRET_PATH = /auth|seed|secret|credential|password/i;
const CODE_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx', '.mts', '.cts', '.vue', '.svelte']);
const HTML_EXT = new Set(['.html', '.htm']);
const TEMPLATE_EXT = new Set(['.html', '.htm', '.ejs', '.erb', '.php', '.jsp', '.njk', '.hbs', '.twig', '.jinja', '.jinja2', '.mustache', '.liquid', '.cshtml', '.vm', '.ftl']);
const SERVER_EXT = new Set(['.py', '.rb', '.php', '.js', '.mjs', '.cjs', '.ts', '.go', '.java', '.cs', '.kt', '.rs', '.ex', '.exs', '.pl', '.scala', '.groovy', '.swift']);
const IMPORT_EXTS = ['.js', '.mjs', '.ts', '.jsx', '.tsx', '.json'];
const RESIDUE_WORDS = ['worstCasePick', 'worst-case-switch', '.worst-case.'];
const DB_FUNCS = ['insertRows', 'selectRows', 'countWhere', 'listColumns', 'updateRows', 'deleteRows'];
// 準備の一式の中に、前の実行が足した点検用の関数の名前が残っていることを見つけるため。
const DB_LEFTOVER_WORDS = /worstCaseMark|insertWorstCaseRows|removeWorstCaseRows|countLeftoverWorstCaseRows|countWorstCaseTables|\bworstCase\b/;

const posix = (p) => p.split(path.sep).join('/');

function parseArgs(argv) {
  const a = { mode: null, request: null, tmp: null, root: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--collect') { a.mode = 'collect'; a.request = argv[++i]; }
    else if (v === '--decide') a.mode = 'decide';
    else if (v === '--tmp') a.tmp = argv[++i];
    else if (v === '--root') a.root = path.resolve(argv[++i] || '');
    else usageError(`知らない引数: ${v}`);
  }
  if (!a.mode) usageError('--collect か --decide が要る');
  if (!a.tmp) usageError('--tmp <一時フォルダ> が要る');
  if (a.mode === 'collect' && !a.request) usageError('--collect <confirmed-request.json> が要る');
  return a;
}
function usageError(msg) {
  process.stderr.write(`使い方: node read-target.js --collect <confirmed-request.json> --tmp <dir> | --decide --tmp <dir> [--root <dir>](${msg})\n`);
  process.exit(2);
}

// ---- 入力の読み取り ----
function readJson(p, what) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { process.stderr.write(`失敗: ${what} を読めない(${p}: ${e.message})\n`); process.exit(2); }
}
function pick(obj, names) {
  for (const n of names) {
    if (obj && Object.prototype.hasOwnProperty.call(obj, n)) {
      let v = obj[n];
      if (v && typeof v === 'object' && 'value' in v) v = v.value;
      if (v === null || v === undefined || v === 'ない' || v === 'なし' || v === '') return null;
      return v;
    }
  }
  return null;
}
function readRequest(p) {
  const r = readJson(p, 'confirmed-request.json');
  return {
    targetPath: pick(r, ['target']),
    devUrl: pick(r, ['devUrl']),
    writePath: pick(r, ['writeTo']),
    scope: pick(r, ['scope']),
    dataOnly: r.range === '点検用のデータと切り替えだけ',
    width: Number.isInteger(r.normalWidth) ? r.normalWidth : null,
    maxWidth: Number.isInteger(r.wideWidth) ? r.wideWidth : null,
  };
}

// ---- ファイルの操作 ----
// フォルダの中の 1 つが、中に入るフォルダ('dir')か、集めるファイル('file')かを返す。シンボリックリンクは、リンク先で決める。アプリのリポジトリをリンクで用意したときも、リンクの中のファイルを集めるため。リンク先がないリンクは数えない(null)。
function kindOf(dirAbs, e) {
  if (e.isDirectory()) return 'dir';
  if (e.isFile()) return 'file';
  if (!e.isSymbolicLink()) return null;
  try {
    const s = fs.statSync(path.join(dirAbs, e.name));
    return s.isDirectory() ? 'dir' : s.isFile() ? 'file' : null;
  } catch (x) { return null; }
}
// フォルダを、実体のパスで初めてたどるときだけ真を返し、seen に足す。リンクが上のフォルダを指して輪になるときと、同じフォルダを 2 つの道で指すときに、2 回たどらないため。
function firstVisit(dirAbs, seen) {
  let real;
  try { real = fs.realpathSync(dirAbs); } catch (e) { return false; }
  if (seen.has(real)) return false;
  seen.add(real);
  return true;
}
// 実体のパス。ないファイルは、あるところまでの上のフォルダの実体のパスに、残りの名前を足したもの。リンクの道と実体の道で書いたパスを比べるため。
function realOf(p) {
  const abs = path.resolve(p);
  try { return fs.realpathSync(abs); } catch (e) {
    const up = path.dirname(abs);
    return up === abs ? abs : path.join(realOf(up), path.basename(abs));
  }
}
function walk(dirAbs, skip, out, seen) {
  out = out || [];
  seen = seen || new Set();
  if (!firstVisit(dirAbs, seen)) return out;
  let ents;
  try { ents = fs.readdirSync(dirAbs, { withFileTypes: true }); } catch (e) { return out; }
  // フォルダを読む順を名前の順にそろえ、同じ入力で同じ出力にするため。
  ents.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of ents) {
    const p = path.join(dirAbs, e.name);
    const k = kindOf(dirAbs, e);
    if (k === 'dir') { if (!skip.has(e.name)) walk(p, skip, out, seen); }
    else if (k === 'file') out.push(p);
  }
  return out;
}
function isFile(p) { try { return fs.statSync(p).isFile(); } catch (e) { return false; } }
function isDir(p) { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } }
function lineStarts(text) { const s = [0]; for (let i = 0; i < text.length; i++) if (text[i] === '\n') s.push(i + 1); return s; }
function lineOf(starts, off) { let lo = 0; let hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= off) lo = m; else hi = m - 1; } return lo + 1; }

// ---- 読み込み先の読み取り ----
function walkHtml(node, fn) { fn(node); for (const c of node.childNodes || []) walkHtml(c, fn); if (node.content) walkHtml(node.content, fn); }

// ファイルから、スクリプトの塊(コードと開始行)と、HTML の <script src> と importmap を取り出す。
function splitFile(rel, text, parse5) {
  const ext = path.extname(rel).toLowerCase();
  const out = { chunks: [], srcRefs: [], importmap: [] };
  if (HTML_EXT.has(ext)) {
    const doc = parse5.parse(text, { sourceCodeLocationInfo: true });
    walkHtml(doc, (n) => {
      if (n.nodeName !== 'script') return;
      const attr = (k) => { const a = (n.attrs || []).find((x) => x.name === k); return a ? a.value : null; };
      const type = (attr('type') || '').toLowerCase();
      const src = attr('src');
      const line = n.sourceCodeLocation ? n.sourceCodeLocation.startLine : 1;
      if (src !== null) { out.srcRefs.push({ spec: src, line }); return; }
      const t = (n.childNodes || []).find((c) => c.nodeName === '#text');
      if (!t) return;
      if (type === 'importmap') {
        try { const m = JSON.parse(t.value); for (const k of Object.keys(m.imports || {})) out.importmap.push(k); } catch (e) { /* 読めない importmap は無視する */ }
        return;
      }
      if (type === '' || type === 'module' || type === 'text/javascript' || type === 'application/javascript') out.chunks.push({ code: t.value, startLine: t.sourceCodeLocation ? t.sourceCodeLocation.startLine : line });
    });
  } else if (CODE_EXT.has(ext)) {
    out.chunks.push({ code: text, startLine: 1 });
  }
  return out;
}

// 値が実行のときに決まるテンプレートの指定を、静的に解決しないため。
function templateFree(s) { return !/\{\{|<%|<\?|\$\{|\{%/.test(s); }

// コードの塊から、読み込み先と API の候補を取り出す。
function scanChunk(chunk, lexer) {
  const edges = [];
  const apis = [];
  const starts = lineStarts(chunk.code);
  const L = (off) => chunk.startLine + lineOf(starts, off) - 1;
  let usedLexer = false;
  try {
    const [imports] = lexer.parse(chunk.code);
    usedLexer = true;
    for (const im of imports) {
      if (im.type === 'import-meta') continue;
      if (im.typeOnly || im.probablyTypeOnly) continue;
      if (typeof im.specifier !== 'string' || im.glob) continue;
      edges.push({ kind: im.type === 'dynamic' ? 'dynamic-import' : 'import', spec: im.specifier, line: L(im.importStart) });
    }
  } catch (e) { /* 字句の解析が通らないコードは、下の文字列の読み取りに回す */ }
  if (!usedLexer) {
    // 字句の解析なしで、型だけの読み込みを除いた import の読み込み先を集めるため。
    const re = /(?:^|[\s;])import\s+(?!type\b[^'"]*\bfrom\b)(?:[^'";]*?\sfrom\s*)?(['"])([^'"]+)\1/gm;
    let m;
    while ((m = re.exec(chunk.code))) edges.push({ kind: 'import', spec: m[2], line: L(m.index) });
  }
  let m;
  // 文字の引数を 1 つだけ持つ require の呼び出しから、読み込み先を取るため。
  const reqRe = /\brequire\(\s*(['"`])([^'"`]+)\1\s*\)/g;
  while ((m = reqRe.exec(chunk.code))) if (!m[2].includes('${')) edges.push({ kind: 'require', spec: m[2], line: L(m.index) });
  // fetch の最初の引数が文字のときに、その文字を呼び出し先として取るため。
  const fetchRe = /\bfetch\(\s*(['"`])([^'"`]+)\1/g;
  while ((m = fetchRe.exec(chunk.code))) {
    let s = m[2];
    // テンプレート文字列の先頭の ${…} だけを外してパスを残し、途中に ${ が残るものは値で変わる道筋として除くため。
    if (m[1] === '`') { s = s.replace(/^\$\{[^}]*\}/, ''); if (s.includes('${')) continue; }
    addFetch(s, L(m.index), 'fetch', edges, apis);
  }
  // fetch の最初の引数が文字でない呼び出しを、式の中の文字を探す対象として見つけるため。
  const fetchExprRe = /\bfetch\(\s*(?=[^'"`\s])/g;
  while ((m = fetchExprRe.exec(chunk.code))) {
    const from = m.index + m[0].length;
    for (const c of fetchArgStrings(chunk.code, from)) addFetchConst(c.value, L(from + c.offset), apis);
  }
  // api.get('/x') のような API クライアントの呼び出しを集めるため。
  const apiRe = /\b([A-Za-z_$][\w$]*)\s*\.\s*(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\3/g;
  while ((m = apiRe.exec(chunk.code))) {
    // 名前に api や client を持たないオブジェクトの get などを、API と見なさないため。
    if (!/api|client|http|axios|request/i.test(m[1])) continue;
    let s = m[4];
    // テンプレート文字列の先頭の ${…} だけを外してパスを残し、途中に ${ が残るものは値で変わる道筋として除くため。
    if (m[3] === '`') { s = s.replace(/^\$\{[^}]*\}/, ''); if (s.includes('${')) continue; }
    addApi(s, L(m.index), `${m[1]}.${m[2]}`, apis);
  }
  // プロジェクトが作った API 用の関数の呼び出しを拾うため。
  const apiFn = /\b(fetchJson|apiGet|getJson|apiFetch|apiRequest|request)\(\s*(['"`])(\/[^'"`]+|https?:\/\/[^'"`]+)\2/g;
  while ((m = apiFn.exec(chunk.code))) addApi(m[3], L(m.index), m[1], apis);
  return { edges, apis };
}
// fetch( の直後から括弧の対応で引数の式の範囲を取り、その中の文字列の定数(値と位置)を返す。
function fetchArgStrings(code, from) {
  const out = [];
  let depth = 1;
  for (let i = from; i < code.length && depth > 0;) {
    const c = code[i];
    if (c === '(' || c === '[' || c === '{') { depth++; i++; continue; }
    if (c === ')' || c === ']' || c === '}') { depth--; i++; continue; }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1, v = '';
      // 逆スラッシュの次の字を 1 つ飛ばし、\' のような字を文字の閉じと取り違えないため。
      while (j < code.length && code[j] !== c) { if (code[j] === '\\') { v += code[j + 1] || ''; j += 2; } else { v += code[j]; j++; } }
      if (!(c === '`' && v.includes('${'))) out.push({ value: v, offset: i - from });
      i = j + 1; continue;
    }
    i++;
  }
  return out;
}
// 式の中の文字列の定数は、/ で始まり、拡張子が .json でないものだけを API の候補にする。
function addFetchConst(spec, line, apis) {
  if (!spec.startsWith('/') || spec.startsWith('//')) return;
  // JSON のファイルは API ではなく読み込み先として扱うため。
  if (/\.json$/i.test(stripQuery(spec))) return;
  addApi(spec, line, 'fetch', apis);
}
// ? と # のあとを外して、パスだけを解決するため。
function stripQuery(s) { return s.split(/[?#]/)[0]; }
function addFetch(spec, line, kind, edges, apis) {
  if (!templateFree(spec)) return;
  const p = stripQuery(spec);
  // 外部の URL と、プロトコルを省いた // の URL を、ファイルとは別に扱うため。
  if (/^https?:\/\//i.test(spec) || /^\/\//.test(spec)) {
    // JSON でない外部の呼び出しを、API の呼び出しとして集めるため。
    if (!/\.json$/i.test(p)) addApi(spec, line, 'fetch', apis);
    else edges.push({ kind, spec, line });
    return;
  }
  // 描くデータの JSON のファイルをたどるため。
  if (/\.json$/i.test(p)) edges.push({ kind, spec, line });
  else addApi(spec, line, 'fetch', apis);
}
function addApi(spec, line, via, apis) {
  // ホストの部分を外し、ホストに関わらず同じパスを同じ API として数えるため。
  let p = stripQuery(spec).replace(/^https?:\/\/[^/]+/i, '').replace(/^\/\/[^/]+/, '');
  if (!p.startsWith('/')) return;
  // JSON のファイルは読み込み先として扱うため。
  if (/\.json$/i.test(p)) return;
  apis.push({ path: p, line, via });
}

// ふだんのデータの候補(値の配列かオブジェクトの宣言)を行ごとに探す。
function findValueCandidates(rel, text, chunks) {
  const out = [];
  const ext = path.extname(rel).toLowerCase();
  if (ext === '.json') {
    // 先頭の BOM を外して、最初の文字で配列かオブジェクトかを判定するため。
    const t = text.replace(/^\uFEFF/, '').trimStart();
    if (t[0] === '[' || t[0] === '{') out.push({ line: 1, name: path.basename(rel) });
    return out;
  }
  const res = [
    // 配列かオブジェクトを代入する const、let、var の宣言を、データの変数として見つけるため。
    [/^\s*(?:export\s+(?:default\s+)?)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:Object\.freeze\(\s*)?[[{]/, (m) => m[1]],
    // 名前のない既定の出力も、データの候補にするため。
    [/^\s*export\s+default\s*(?:Object\.freeze\(\s*)?[[{]/, () => 'default'],
    // CommonJS の出力も、データの候補にするため。
    [/^\s*module\.exports\s*=\s*[[{]/, () => 'module.exports'],
    // window などのグローバルに置くデータも、候補にするため。
    [/^\s*(?:window|globalThis|self)\.([A-Za-z_$][\w$]*)\s*=\s*[[{]/, (m) => m[1]],
  ];
  for (const ch of chunks) {
    const lines = ch.code.split('\n');
    lines.forEach((ln, i) => {
      for (const [re, nm] of res) {
        const m = re.exec(ln);
        if (m) { out.push({ line: ch.startLine + i, name: nm(m) }); break; }
      }
    });
  }
  return out;
}

// ---- 画面が呼ぶ API の呼び出しの部品(api.members.list(...) の先の道筋の文字) ----
// コメントと文字列の中身を空白にした、同じ長さの文字列を返す。テンプレートの ${} の中はコードとして残す。括弧の対応と名前の探しを、文字列とコメントに惑わされずに行うため。
function maskCode(code) {
  const out = code.split('');
  const blank = (a, b) => { for (let k = a; k < b && k < code.length; k++) if (out[k] !== '\n') out[k] = ' '; };
  const str = (i) => {
    const q = code[i];
    let j = i + 1;
    // 逆スラッシュの次の字を 1 つ飛ばし、\' のような字を閉じと取り違えないため。
    while (j < code.length && code[j] !== q && code[j] !== '\n') j += code[j] === '\\' ? 2 : 1;
    blank(i + 1, j);
    return j + 1;
  };
  const tpl = (i) => {
    let j = i + 1;
    let from = j;
    while (j < code.length) {
      // 逆スラッシュの次の字を 1 つ飛ばし、\` を閉じと取り違えないため。
      if (code[j] === '\\') { j += 2; continue; }
      if (code[j] === '`') { blank(from, j); return j + 1; }
      // ${ の 2 字を飛ばして中を読み、${} の中の括弧と文字列も正しく数えるため。
      if (code[j] === '$' && code[j + 1] === '{') { blank(from, j); j = run(j + 2, true) + 1; from = j; continue; }
      j++;
    }
    blank(from, j);
    return j;
  };
  const run = (i, untilBrace) => {
    let depth = 0;
    while (i < code.length) {
      const c = code[i];
      if (c === '/' && code[i + 1] === '/') { const e = code.indexOf('\n', i); const end = e < 0 ? code.length : e; blank(i, end); i = end; continue; }
      // /* から */ までを空白にし、塊のコメントの中の字を数えないため。
      if (c === '/' && code[i + 1] === '*') { const e = code.indexOf('*/', i + 2); const end = e < 0 ? code.length : e + 2; blank(i, end); i = end; continue; }
      if (c === "'" || c === '"') { i = str(i); continue; }
      if (c === '`') { i = tpl(i); continue; }
      if (c === '{') depth++;
      else if (c === '}') { if (untilBrace && depth === 0) return i; depth--; }
      i++;
    }
    return i;
  };
  run(0, false);
  return out.join('');
}
// 開く括弧の位置から、対応する閉じる括弧の位置を返す(コメントと文字列を空白にした文字で数える)。
function closeOf(masked, open) {
  let depth = 0;
  for (let i = open; i < masked.length; i++) {
    const c = masked[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if ((c === ')' || c === ']' || c === '}') && --depth === 0) return i;
  }
  return masked.length;
}
// オブジェクトの { と } の間で、深さ 0 の名前 name の値の範囲 [始まり, 終わり] を返す。値がないときは null。
function propRange(masked, open, close, name) {
  let depth = 0;
  let atKey = true;
  for (let i = open + 1; i < close; i++) {
    const c = masked[i];
    if (c === '(' || c === '[' || c === '{') { depth++; atKey = false; continue; }
    if (c === ')' || c === ']' || c === '}') { depth--; continue; }
    if (depth !== 0) continue;
    if (c === ',') { atKey = true; continue; }
    // 名前の頭の字だけを見て、空白を飛ばすため。
    if (!atKey || /\s/.test(c)) continue;
    atKey = false;
    // 名前の範囲を、先の 200 字の中で決めるため。
    const m = /^(?:async\s+)?(?:(['"])\s*\1|[A-Za-z_$][\w$]*)/.exec(masked.slice(i, i + 200));
    if (!m) continue;
    // async を外した名前で比べ、中身を空白にした引用符の名前は比べないため。
    const key = m[1] ? null : m[0].replace(/^async\s+/, '');
    const after = i + m[0].length;
    // 名前のあとの 50 字の中の最初の字で、値か関数の形かを見分けるため。
    const rest = /^\s*([:(])/.exec(masked.slice(after, after + 50));
    if (key !== name || !rest) continue;
    if (rest[1] === '(') { let e = closeOf(masked, after + rest[0].length - 1); const b = masked.indexOf('{', e); return [i, b < 0 ? e : Math.min(closeOf(masked, b), close)]; }
    let e = after + rest[0].length;
    let d = 0;
    for (; e < close; e++) {
      const x = masked[e];
      if (x === '(' || x === '[' || x === '{') d++;
      else if (x === ')' || x === ']' || x === '}') d--;
      else if (x === ',' && d === 0) break;
    }
    return [after + rest[0].length, e];
  }
  return null;
}
// 範囲の中の文字列の定数のうち、/ で始まる道筋(.json でないもの。クエリは除く)を返す。
function routeStrings(code, masked, from, to) {
  const out = [];
  for (let i = from; i < to; i++) {
    const q = masked[i];
    if (q !== "'" && q !== '"' && q !== '`') continue;
    const j = masked.indexOf(q, i + 1);
    if (j < 0 || j > to) break;
    let s = code.slice(i + 1, j);
    i = j;
    // テンプレート文字列の先頭の ${…} だけを外してパスを残し、途中に ${ が残るものは値で変わる道筋として除くため。
    if (q === '`') { s = s.replace(/^\$\{[^}]*\}/, ''); if (s.includes('${')) continue; }
    s = stripQuery(s);
    // / で始まり JSON でない文字だけを、API のパスとして集めるため。
    if (s.startsWith('/') && !s.startsWith('//') && !/\.json$/i.test(s)) out.push(s);
  }
  return out;
}
// 対象のファイルの <読み込んだ名前>.<名前>...(...) の呼び出しを、読み込み先のファイルのオブジェクトの名前の値までたどり、その中の道筋の文字を返す。
function clientApiPaths(targetAbs, chunks, edges, files, texts, root) {
  const out = [];
  const rel = (p) => posix(path.relative(root, p));
  for (const ch of chunks) {
    const masked = maskCode(ch.code);
    const starts = lineStarts(ch.code);
    const binds = new Map();
    // 読み込んだ名前と読み込み先を集めるため。
    const imRe = /\bimport\s+([^;]*?)\s*\bfrom\s*(['"])/g;
    let m;
    while ((m = imRe.exec(masked))) {
      const q = m.index + m[0].length - 1;
      const spec = ch.code.slice(q + 1, masked.indexOf(m[2], q + 1));
      const edge = edges.find((e) => e.from === rel(targetAbs) && e.spec === spec && e.status === 'resolved');
      if (!edge) continue;
      // 型だけの読み込みの形を外して名前を読むため。
      const clause = m[1].replace(/^type\s+/, '');
      // 波括弧の中の名前付きの読み込みを集めるため。
      const named = /\{([^}]*)\}/.exec(clause);
      if (named) for (const part of named[1].split(',')) {
        // 名前ごとの type を外して、名前の形を読むため。
        const p = part.trim().replace(/^type\s+/, '');
        // as の別名があればそれを、対象のファイルの中で使う名前として知るため。
        const nm = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(p);
        // 型だけの読み込みは呼び出しにならないため。
        if (nm && !/^type\s/.test(part.trim())) binds.set(nm[2] || nm[1], { name: nm[1], to: edge.to });
      }
      // export default の値を読み込む名前も集めるため。
      const def = /^([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(clause.trim());
      if (def) binds.set(def[1], { name: 'default', to: edge.to });
    }
    // api.members と .list( を別の行に書いた呼び出しも見つけるため。
    const callRe = /\b([A-Za-z_$][\w$]*)((?:\s*\.\s*[A-Za-z_$][\w$]*)+)\s*\(/g;
    while ((m = callRe.exec(masked))) {
      const b = binds.get(m[1]);
      if (!b) continue;
      const chain = m[2].split('.').map((s) => s.trim()).filter(Boolean);
      for (const toRel of b.to) {
        const modAbs = path.resolve(root, toRel);
        const mt = texts.get(modAbs);
        if (!files.has(modAbs) || typeof mt !== 'string') continue;
        const mm = maskCode(mt);
        // 名前の $ を逃がした正規表現で、たどるオブジェクトの始まりを見つけるため。
        const decl = b.name === 'default' ? /\bexport\s+default\s*\{/.exec(mm) : new RegExp(`\\b(?:const|let|var)\\s+${b.name.replace(/\$/g, '\\$')}\\s*(?::[^=]+)?=\\s*\\{`).exec(mm);
        if (!decl) continue;
        let range = [decl.index + decl[0].length - 1, closeOf(mm, decl.index + decl[0].length - 1)];
        let walked = 0;
        for (const key of chain) {
          if (mm[range[0]] !== '{') break;
          const r = propRange(mm, range[0], range[1], key);
          if (!r) { walked = -1; break; }
          let s = r[0];
          // 空白を飛ばして、値が { で始まるかを見るため。
          while (s < r[1] && /\s/.test(mm[s])) s++;
          range = [s, r[1]];
          walked++;
        }
        if (walked <= 0) continue;
        for (const p of [...new Set(routeStrings(mt, mm, range[0], range[1]))]) out.push({ file: rel(targetAbs), line: ch.startLine + lineOf(starts, m.index) - 1, call: [m[1], ...chain].join('.'), from: toRel, path: p });
      }
    }
  }
  return out;
}

// ---- 読み込み先の探し方 ----
function resolveSpec(spec, fromAbs, projectAbs, root) {
  const p = stripQuery(spec);
  const base = p.startsWith('/') ? path.join(projectAbs, p) : path.resolve(path.dirname(fromAbs), p);
  const searched = [];
  const found = [];
  const tryPath = (c) => { searched.push(posix(path.relative(root, c))); if (isFile(c)) { found.push(c); return true; } return false; };
  tryPath(base);
  if (found.length === 0 && path.extname(p) === '') {
    for (const e of IMPORT_EXTS) if (tryPath(base + e)) break;
    if (found.length === 0) for (const e of IMPORT_EXTS) if (tryPath(path.join(base, 'index' + e))) break;
  }
  return { found, searched };
}
function suffixSearch(spec, projectAbs, root, allFiles) {
  // 先頭の ./ と ../ を外し、末尾の一致で比べるため。
  const p = stripQuery(spec).replace(/^(?:\.{0,2}\/)+/, '');
  if (!p) return { found: [], searched: [] };
  const found = allFiles.filter((f) => f === path.join(projectAbs, p) || posix(f).endsWith('/' + p));
  return { found, searched: [`<プロジェクトのフォルダの下の全階層>/${p}`] };
}

// ---- プロジェクトのフォルダ ----
function findProject(startDirAbs, root) {
  let d = startDirAbs;
  let repoRoot = null;
  let projectDir = null;
  for (;;) {
    const hasGit = fs.existsSync(path.join(d, '.git'));
    if (hasGit && !repoRoot) repoRoot = d;
    if (!projectDir && isFile(path.join(d, 'package.json'))) projectDir = d;
    if (projectDir || hasGit) break;
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  if (!repoRoot) {
    let e = startDirAbs;
    for (;;) { if (fs.existsSync(path.join(e, '.git'))) { repoRoot = e; break; } const up = path.dirname(e); if (up === e) break; e = up; }
  }
  return { projectDir: projectDir || startDirAbs, repoRoot };
}

// ---- 画面に値を渡すサーバーのコードの探し方(DB の道) ----
// サーバーのコードを探す範囲の下のファイルを返す。依存、履歴、テストのフォルダ、準備の一式のフォルダ、.e2e、Python の仮想環境(pyvenv.cfg を持つフォルダを含む)を除く。
function walkServer(dirAbs, kitAbs, out, seen) {
  out = out || [];
  seen = seen || new Set();
  if (!firstVisit(dirAbs, seen)) return out;
  let ents;
  try { ents = fs.readdirSync(dirAbs, { withFileTypes: true }); } catch (e) { return out; }
  // フォルダを読む順を名前の順にそろえ、同じ入力で同じ出力にするため。
  ents.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const kitReal = realOf(kitAbs);
  for (const e of ents) {
    const p = path.join(dirAbs, e.name);
    const k = kindOf(dirAbs, e);
    if (k === 'dir') {
      // 準備の一式のフォルダは、リンクの道でたどったときも除くため、実体のパスで比べる。
      if (SERVER_SKIP_DIRS.has(e.name) || TEST_DIRS.has(e.name) || realOf(p) === kitReal || isFile(path.join(p, 'pyvenv.cfg'))) continue;
      walkServer(p, kitAbs, out, seen);
    } else if (k === 'file') out.push(p);
  }
  return out;
}
// API のパスから、サーバーのコードが道筋の文字として持つ形を返す。頭の /api を外した形と、頭からの区切りまでの形(APIRouter(prefix="/members") のようにプレフィックスだけを持つ形)も含め、/api だけの形は除く。
function routeWords(p) {
  const out = new Set();
  const forms = [p];
  // /api を別に書くサーバーのコードも見つけるため、/api を外した形も探す。
  if (/^\/api(\/|$)/.test(p)) forms.push(p.slice(4));
  for (const f of forms) {
    const segs = f.split('/').filter(Boolean);
    for (let k = segs.length; k >= 1; k--) {
      const w = '/' + segs.slice(0, k).join('/');
      if (w !== '/api') out.add(w);
    }
  }
  return [...out];
}
// 経路を決める書き方の中の道筋の文字を返す。.get( .post( .put( .patch( .delete( .route( .all( .use( .head( .options( の最初の引数(@router.get( のデコレーターと app.get( を含む)と、prefix= か prefix: の値。文書やデータの中の道筋の字を数えないため。
function routeLiterals(text) {
  const out = new Set();
  // FastAPI、Flask、Express、Hono の経路の書き方を拾うため。
  const res = [/\.(?:get|post|put|patch|delete|route|all|use|head|options)\s*\(\s*(['"`])([^'"`\n]*)\1/g, /\bprefix\s*[=:]\s*(['"`])([^'"`\n]*)\1/g];
  for (const re of res) {
    let m;
    // 値で変わる道筋を集めず、末尾の / の有無に関わらず同じ道筋として比べるため。
    while ((m = re.exec(text))) if (m[2].startsWith('/') && !m[2].includes('${')) out.add(m[2].replace(/\/+$/, '') || '/');
  }
  return out;
}
// Python のモデルのクラスの名前 → 表の名前を集める。__tablename__ を持つクラスはその値、table=True のクラスはクラスの名前の小文字。サーバー側のスクリプトが使う表の名前を、モデルのクラスの名前から求めるため。
function modelTables(text, map) {
  // 行頭のクラスの宣言を見つけるため。
  const re = /^class\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:/gm;
  const heads = [];
  let m;
  while ((m = re.exec(text))) heads.push({ name: m[1], args: m[2], at: m.index });
  heads.forEach((h, i) => {
    const body = text.slice(h.at, i + 1 < heads.length ? heads[i + 1].at : text.length);
    // 表の名前をクラスが __tablename__ で決めているかを見るため。
    const tn = /^\s+__tablename__\s*=\s*['"](\w+)['"]/m.exec(body);
    if (tn) map.set(h.name, tn[1]);
    // SQLModel が既定でクラスの名前の小文字を表の名前にするため。
    else if (/\btable\s*=\s*True\b/.test(h.args)) map.set(h.name, h.name.toLowerCase());
  });
}
// サーバー側のスクリプトの文字が使う表の名前を返す。SQL の FROM、JOIN、INTO、UPDATE、TABLE のあとの名前、.from(、.from_(、.table(、Table( の文字、__tablename__ の値と、文字が語として持つモデルのクラスの表の名前。
function usedTables(text, models) {
  const out = new Set();
  // SQL の表の名前と、.from( や Table( などの呼び出しが持つ表の名前の、両方の書き方を拾うため。
  const res = [/\b(?:FROM|JOIN|INTO|UPDATE|TABLE)\s+(?:["`]?\w+["`]?\.)?["`]?([A-Za-z_]\w*)/g, /\.(?:from_?|table)\(\s*['"`](\w+)['"`]/g, /\bTable\(\s*['"`](\w+)['"`]/g, /\b__tablename__\s*=\s*['"](\w+)['"]/g];
  for (const re of res) {
    let m;
    while ((m = re.exec(text))) out.add(m[1].toLowerCase());
  }
  // モデルのクラスの名前を語として持つ文字も、その表を使うとみなすため。
  for (const [cls, table] of models) if (new RegExp(`\\b${cls}\\b`).test(text)) out.add(table.toLowerCase());
  return out;
}
// SQL の文字が、表の名前のどれかを、CREATE TABLE か ALTER TABLE のあとの名前(スキーマと引用符を許す)として持つかを返す。
function sqlUsesTable(text, tables) {
  // ALTER TABLE public."members" のような書き方も拾い、表を読むだけの SELECT の SQL を候補にしないため。
  const re = /\b(?:CREATE|ALTER)\s+TABLE\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?(?:ONLY\s+)?(?:"?\w+"?\.)?"?([A-Za-z_]\w*)"?/gi;
  let m;
  while ((m = re.exec(text))) if (tables.has(m[1].toLowerCase())) return true;
  return false;
}

// 調べて合わせるサブエージェントが書いた <一時フォルダ>/target-fix.json の serverScripts を確かめ、サーバー側のスクリプトのパス(作業フォルダからの相対)の一覧を返す。ファイルがないときは null を返す。
// 根拠は、探す範囲の下の、サーバーの言語のファイル(画面のファイルと、画面が読み込むファイルと、準備の一式のフォルダの下と、パスに auth、seed、secret、credential、password を含むファイルを除く)の、その行の文字そのまま(4 文字以上)とする。外れたときは、外れの行を持って、調べて合わせるに回す。
function fixedServerScripts(args, searchAbs, kitAbs, screenSet) {
  const file = path.join(args.tmp, 'target-fix.json');
  if (!isFile(file)) return null;
  const root = args.root;
  const data = readJson(file, 'target-fix.json');
  const list = data && Array.isArray(data.serverScripts) ? data.serverScripts : null;
  const errs = [];
  const out = [];
  if (!list || list.length === 0) errs.push('外れ: target-fix.json の serverScripts: 1 つ以上の配列でない');
  (list || []).forEach((ev, i) => {
    const at = `target-fix.json の serverScripts[${i}]`;
    if (!ev || typeof ev.file !== 'string' || !Number.isInteger(ev.line) || ev.line < 1 || typeof ev.quote !== 'string') { errs.push(`外れ: ${at}: file、line(1 以上の整数)、quote の形でない`); return; }
    if ([...ev.quote].length < 4) { errs.push(`外れ: ${at}.quote: 4 文字未満`); return; }
    const abs = path.resolve(root, ev.file);
    const inSearch = posix(path.relative(searchAbs, abs));
    // 準備の一式のフォルダの下かは、リンクの道で書いたパスも見分けるため、実体のパスで比べる。
    const absReal = realOf(abs), kitReal = realOf(kitAbs);
    if (inSearch.startsWith('..') || path.isAbsolute(inSearch) || absReal === kitReal || absReal.startsWith(kitReal + path.sep)) { errs.push(`外れ: ${at}.file: ${ev.file} が、サーバーのコードを探す範囲の下にないか、準備の一式のフォルダの下にある`); return; }
    if (!SERVER_EXT.has(path.extname(abs).toLowerCase()) || screenSet.has(abs)) { errs.push(`外れ: ${at}.file: ${ev.file} が、サーバーの言語のファイルでないか、画面のファイルか画面が読み込むファイル`); return; }
    if (SECRET_PATH.test(inSearch)) { errs.push(`外れ: ${at}.file: ${ev.file} のパスが、auth、seed、secret、credential、password のどれかを含む`); return; }
    let lines;
    try { lines = fs.readFileSync(abs, 'utf8').split('\n'); } catch (e) { errs.push(`外れ: ${at}.file: ${ev.file} を読めない`); return; }
    if (ev.line > lines.length) { errs.push(`外れ: ${at}.line: ${ev.file} は ${lines.length} 行しかない`); return; }
    // 行末の CR を外して、根拠がそのファイルのその行の文字そのままであることを確かめるため。
    if (!lines[ev.line - 1].replace(/\r$/, '').includes(ev.quote)) { errs.push(`外れ: ${at}.quote: ${ev.file}:${ev.line} の行にその文字がない`); return; }
    out.push(posix(path.relative(root, abs)));
  });
  if (errs.length > 0) route('調べて合わせるサブエージェントが書いた target-fix.json が、確かめに外れた。', errs);
  return [...new Set(out)];
}

// ---- 準備の一式 ----
// 準備の一式の形。新しい形は e2e/ の直下の e2e.config.ts と info/準備情報.json で見分け、前の形は info/準備情報.json がなく、直下に 準備情報.json か tools/run-e2e.mjs を持つ。どちらでもないときは null(一式に数えない)。
function kitLayout(dir) {
  if (!isFile(path.join(dir, 'e2e.config.ts'))) return null;
  if (isFile(e2ePath(dir, 'info/準備情報.json'))) return '新しい形';
  if (isFile(path.join(dir, '準備情報.json')) || isFile(path.join(dir, 'tools', 'run-e2e.mjs'))) return '前の形';
  return null;
}
// 形ごとの、一式が持つファイルの置き場(一式のフォルダからの相対)。
const KIT_PATHS = {
  '新しい形': { run: 'lib/run-e2e.mjs', info: 'info/準備情報.json', auth: 'lib/auth.setup.e2e.ts', data: 'lib/data.ts', users: 'lib/users.mjs' },
  '前の形': { run: 'tools/run-e2e.mjs', info: '準備情報.json', auth: 'tests/auth.setup.e2e.ts', data: 'prep/data.ts', users: null },
};
// e2e.config.ts の tests の値(文字か、文字の配列)から、探す先のフォルダ(glob の字の前まで)の一覧を取る。tests がないときは ['tests'](e2e の既定)。
function testsDirsOf(cfg) {
  // 新しい形の設定が tests を配列か 1 つの文字で書くため。
  const m = cfg ? /\btests\s*:\s*(\[[^\]]*\]|(['"`])[^'"`]+\2)/.exec(cfg) : null;
  if (!m) return ['tests'];
  // 配列の中の引用符で囲んだ文字を、1 つずつの glob として取り出すため。
  const pats = [...m[1].matchAll(/(['"`])([^'"`]+)\1/g)].map((x) => x[2]);
  const dirs = pats.map((p) => {
    const segs = p.split('/');
    const keep = [];
    // glob の字を持つ区切りか、最後の拡張子付きの名前の手前までを、探す先のフォルダとするため。
    for (const s of segs) { if (/[*?{[]/.test(s) || /\.[A-Za-z0-9]+$/.test(s) && s === segs[segs.length - 1]) break; keep.push(s); }
    return keep.join('/') || '.';
  });
  return [...new Set(dirs)];
}
// 前の形から新しい形へ移す表。e2e/ の決まりの定義 assets/e2e-layout.json(scripts/e2e-layout.mjs が読むのと同じファイル)の legacy を読む。
// このスクリプトは CommonJS で、ほかの関数が同期で呼ぶので、ES モジュールの e2e-layout.mjs を import せず、同じ JSON を require で読む。
function legacyTable() {
  return require('../assets/e2e-layout.json').legacy;
}
// 前の形の一式に実際にあるファイルとフォルダを、legacy の表の行に当て、移す手順 [{ from, to }] を作る。<工程> などの置き換えは、当たった字を to に入れる。
// <補助の設定ファイル> の行は、直下のファイルのうち、直下に置ける 4 つのファイルと、ほかの行に当たるファイルを除いたものに当てる。
function migrateSteps(dir) {
  const rows = legacyTable();
  const names = fs.readdirSync(dir, { withFileTypes: true });
  const here = names.map((e) => e.name + (e.isDirectory() ? '/' : ''));
  for (const d of ['tools', 'prep', 'tests']) if (isDir(path.join(dir, d))) for (const n of fs.readdirSync(path.join(dir, d))) here.push(d + '/' + n);
  const out = [];
  const used = new Set();
  for (const r of rows) {
    if (r.from === '<補助の設定ファイル>') continue;
    // 山括弧の穴を 1 区切りの名前に、そのほかの字を逃がした文字に置き換え、表の行の形を正規表現にするため。
    const re = new RegExp('^' + r.from.split(/(<[^>]+>)/).map((s) => (/^<[^>]+>$/.test(s) ? '([^/]+)' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('') + '$');
    // 山括弧の穴を、置き換えの先に名前を写す順に集めるため。
    const holes = r.from.match(/<[^>]+>/g) || [];
    for (const h of here) {
      const x = re.exec(h);
      if (!x || used.has(h)) continue;
      let to = r.to;
      holes.forEach((name, i) => { to = to.split(name).join(x[i + 1]); });
      out.push({ from: h, to });
      used.add(h);
    }
  }
  const aux = rows.find((r) => r.from === '<補助の設定ファイル>');
  const ROOT_FILES = new Set(['package.json', 'package-lock.json', '.npmrc', 'e2e.config.ts']);
  // 新しい形が直下に決まった 4 つのファイルだけを置くので、ほかのファイルを補助の設定ファイルとして移すため。
  if (aux) for (const e of names) if (e.isFile() && !ROOT_FILES.has(e.name) && !used.has(e.name)) out.push({ from: e.name, to: aux.to.replace('<補助の設定ファイル>', e.name) });
  return out;
}
function inspectKit(configAbs, root) {
  const dir = path.dirname(configAbs);
  const rel = (p) => posix(path.relative(root, p));
  const layout = kitLayout(dir);
  const P = KIT_PATHS[layout];
  const missing = [];
  const readSafe = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } };
  const cfg = readSafe(configAbs);
  // 設定のファイルが defineConfig を持つかで、設定のファイルの有無を確かめるため。
  if (!cfg || !/\bdefineConfig\s*\(/.test(cfg)) missing.push('設定のファイル(e2e.config.ts の defineConfig)');
  if (!isFile(path.join(dir, P.run))) missing.push(`e2e を呼ぶスクリプト(${P.run})`);
  let db = null; try { db = JSON.parse(readSafe(path.join(dir, P.info))).categories['データ'].db; } catch (e) { db = null; }
  if (!db || !db.kind || typeof db.kind.value !== 'string') missing.push(`準備情報(${P.info} の \`データ.db\`)`);
  const auth = readSafe(path.join(dir, P.auth));
  if (!auth || !/session\.save\(/.test(auth)) missing.push(`ログインの状態を保存する setup(${P.auth} の session.save)`);
  // 点検のテストが userFor でログインの状態の名前を引くため。
  if (P.users && !/\buserFor\b/.test(readSafe(path.join(dir, P.users)) || '')) missing.push(`利用者を役割で引く部品(${P.users} の userFor)`);
  const data = readSafe(path.join(dir, P.data));
  // lib/data.ts は、準備のスキルが作り直すか(4 つの DB)、プロジェクトが書く(ほかの DB)。どちらでも、ファイルの中に 6 つの関数を書き出していればよい。
  // 前の形の印(CRUD_BEGIN と CRUD_END)の間に書いた一式も、同じ見方で当たる。
  const crudOk = Boolean(data) && DB_FUNCS.every((f) => new RegExp(`export\\s+(async\\s+)?function\\s+${f}\\s*\\(`).test(data));
  if (!crudOk) missing.push(`汎用の DB の操作の 6 つの関数(${P.data} の insertRows、selectRows、countWhere、listColumns、updateRows、deleteRows)`);
  return {
    dir: rel(dir) || '.',
    config: rel(configAbs),
    layout,
    preparationInfo: rel(path.join(dir, P.info)),
    authSetup: rel(path.join(dir, P.auth)),
    prepData: rel(path.join(dir, P.data)),
    users: P.users ? rel(path.join(dir, P.users)) : null,
    testsDirs: testsDirsOf(cfg).map((d) => rel(path.resolve(dir, d)) || '.'),
    missing,
    migrate: layout === '前の形' ? migrateSteps(dir) : [],
  };
}
// 準備の一式の e2e.config.ts を集める。SKILL.md を直下に持つフォルダ(スキルのフォルダ)は、歩き始めのフォルダでないときに下りない。スキル自身の見本とテストを拾わないため。
function walkKits(dirAbs, out, top, seen) {
  seen = seen || new Set();
  if (!firstVisit(dirAbs, seen)) return out;
  let ents;
  try { ents = fs.readdirSync(dirAbs, { withFileTypes: true }); } catch (e) { return out; }
  if (!top && ents.some((e) => e.isFile() && e.name === 'SKILL.md')) return out;
  // フォルダを読む順を名前の順にそろえ、同じ入力で同じ出力にするため。
  ents.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of ents) {
    const p = path.join(dirAbs, e.name);
    const k = kindOf(dirAbs, e);
    if (k === 'dir') { if (!KIT_SKIP_DIRS.has(e.name)) walkKits(p, out, false, seen); }
    else if (k === 'file' && e.name === 'e2e.config.ts' && kitLayout(dirAbs)) out.push(p);
  }
  return out;
}
function findKits(root, request) {
  const roots = [root];
  if (request.writePath) {
    const a = path.resolve(root, request.writePath);
    const d = isDir(a) ? a : isFile(a) ? path.dirname(a) : null;
    if (d) roots.push(d);
  }
  const seen = new Set();
  const configs = [];
  for (const r of roots) {
    for (const f of walkKits(r, [], true)) {
      let real = f;
      try { real = fs.realpathSync(f); } catch (e) { /* そのまま */ }
      if (seen.has(real)) continue;
      seen.add(real);
      configs.push(f);
    }
  }
  // 実行ごとに同じ順にするため。
  configs.sort();
  return configs;
}

// ---- ログインの状態のファイル(API の道) ----
function findStorageState(projectAbs, targetDirAbs, root) {
  // playwright.config の 4 つの拡張子のファイルから、storageState の指定を読むため。
  const cfgs = walk(projectAbs, SKIP_DIRS).filter((f) => /^playwright\.config\.(ts|js|mjs|cjs)$/.test(path.basename(f)));
  if (cfgs.length === 0) return { path: null, config: null };
  let chosen = null;
  let d = targetDirAbs;
  for (;;) {
    const hit = cfgs.filter((f) => path.dirname(f) === d);
    if (hit.length > 0) { chosen = hit[0]; break; }
    if (d === projectAbs) break;
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  chosen = chosen || cfgs[0];
  const text = fs.readFileSync(chosen, 'utf8');
  let projFrom = -1;
  let projTo = -1;
  // projects の配列の範囲を求め、プロジェクトごとの設定を見分けるため。
  const pm = /\bprojects\s*:\s*\[/.exec(text);
  if (pm) {
    projFrom = pm.index;
    let depth = 0;
    for (let i = pm.index + pm[0].length - 1; i < text.length; i++) {
      if (text[i] === '[') depth++;
      else if (text[i] === ']' && --depth === 0) { projTo = i; break; }
    }
    if (projTo < 0) projTo = text.length;
  }
  const all = [];
  // storageState の値が、文字のパスか変数の名前のどちらの書き方でも取るため。
  const re = /\bstorageState\s*:\s*(?:(['"`])([^'"`]+)\1|([A-Za-z_$][\w$.]*))/g;
  let m;
  while ((m = re.exec(text))) all.push({ idx: m.index, lit: m[2], id: m[3] });
  if (all.length === 0) return { path: null, config: posix(path.relative(root, chosen)) };
  const useOnes = all.filter((x) => projFrom < 0 || x.idx < projFrom || x.idx > projTo);
  const sel = (useOnes.length ? useOnes : all)[0];
  let abs = null;
  if (sel.lit) abs = path.resolve(path.dirname(chosen), sel.lit);
  else abs = evalConst(sel.id, chosen, new Set());
  return { path: abs ? posix(path.relative(root, abs)) : null, config: posix(path.relative(root, chosen)) };
}
function evalExpr(expr, dirAbs) {
  const e = expr.trim();
  // 引用符で囲んだだけの式を、そのままパスとして解決するため。
  let m = /^(['"`])([^'"`]*)\1$/.exec(e);
  if (m) return path.resolve(dirAbs, m[2]);
  // path.join と path.resolve のよくある書き方を読むため。
  m = /^path\.(?:join|resolve)\(([^)]*)\)$/.exec(e);
  if (m) {
    const parts = [];
    for (const a of m[1].split(',')) {
      const t = a.trim();
      if (t === '__dirname' || t === "import.meta.dirname") parts.push(dirAbs);
      // 引数のうち引用符で囲んだ文字だけをパスの部分とし、ほかの式は解決できないとするため。
      else { const s = /^(['"`])([^'"`]*)\1$/.exec(t); if (!s) return null; parts.push(s[2]); }
    }
    return path.resolve(dirAbs, path.join(...parts));
  }
  return null;
}
function evalConst(id, fileAbs, seen) {
  const key = fileAbs + '#' + id;
  if (seen.has(key)) return null;
  seen.add(key);
  const text = fs.readFileSync(fileAbs, 'utf8');
  const name = id.split('.').pop();
  // 名前の $ を逃がし、その名前の変数の宣言の右辺を取るため。
  const dm = new RegExp(`(?:const|let|var)\\s+${name.replace(/\$/g, '\\$')}\\s*(?::[^=]+)?=\\s*([^;\\n]+)`).exec(text);
  if (dm) { const v = evalExpr(dm[1], path.dirname(fileAbs)); if (v) return v; }
  // 名前の $ を逃がし、その名前を取り込んだ import の読み込み先を取るため。
  const imp = new RegExp(`import\\s*\\{[^}]*\\b${name.replace(/\$/g, '\\$')}\\b[^}]*\\}\\s*from\\s*(['"])([^'"]+)\\1`).exec(text);
  if (imp && imp[2].startsWith('.')) {
    const r = resolveSpec(imp[2], fileAbs, path.dirname(fileAbs), path.dirname(fileAbs));
    if (r.found[0]) return evalConst(name, r.found[0], seen);
  }
  return null;
}

// ---- 集める ----
async function collect(args) {
  const root = args.root;
  const request = readRequest(args.request);
  if (!request.targetPath) abort('<対象のパス> を読めない。', '確かめる部品か画面のパスを書く(パスを確かめてから、もう一度実行する)。');
  const lexerMod = await loadLexer();
  const parse5 = await loadParse5();
  const rel = (p) => posix(path.relative(root, p));

  const targetAbs = path.resolve(root, request.targetPath);
  let targetFilesAbs = [];
  if (isFile(targetAbs)) targetFilesAbs = [targetAbs];
  else if (isDir(targetAbs)) {
    const all = [];
    const seenT = new Set();
    const walkT = (d) => {
      if (!firstVisit(d, seenT)) return;
      let ents;
      try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
      // フォルダを読む順を名前の順にそろえ、同じ入力で同じ出力にするため。
      ents.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const e of ents) {
        const p = path.join(d, e.name);
        const k = kindOf(d, e);
        if (k === 'dir') { if (!TEST_DIRS.has(e.name) && !SKIP_DIRS.has(e.name)) walkT(p); }
        // テストのファイルを対象にしないため。
        else if (k === 'file' && !/\.(test|spec)\./.test(e.name)) all.push(p);
      }
    };
    walkT(targetAbs);
    targetFilesAbs = all;
  }
  // 準備の一式が作業フォルダの下になく、対象が作業フォルダの外にあるときは、テストを動かす場所と対象が別のリポジトリなので、止める。対象を持つリポジトリの根から、最初から流し直させる。
  const outsideRoot = (() => { const r = path.relative(root, targetAbs); return r === '..' || r.startsWith('..' + path.sep) || path.isAbsolute(r); })();
  if (outsideRoot && findKits(root, request).length === 0) {
    const repo = findProject(isDir(targetAbs) ? targetAbs : path.dirname(targetAbs), root).repoRoot;
    abort(`準備の一式が作業フォルダの下になく、対象 ${request.targetPath} が作業フォルダの外にある。`, `対象を持つリポジトリの根${repo ? '(' + posix(repo) + ')' : ''}で作業して、最初から流し直す(そのリポジトリに、setting-up-e2e-test-harness で準備の一式を作っておく)。`);
  }
  if (targetFilesAbs.length > MAX_FILES) abort(`集めたファイルが ${targetFilesAbs.length} 件あり、上限の ${MAX_FILES} 件を超える。`, '確かめる部品か画面のファイルを 1 つに絞ったパスを書いて、もう一度実行する。');
  if (targetFilesAbs.length === 0) abort(`${request.targetPath} を読めない。`, '確かめる部品か画面のパスを書く(パスを確かめてから、もう一度実行する)。');
  const texts = new Map();
  const unreadable = [];
  for (const f of targetFilesAbs) {
    try { texts.set(f, fs.readFileSync(f, 'utf8')); } catch (e) { unreadable.push(rel(f)); }
  }
  if (unreadable.length > 0) abort(`${unreadable.join('、')} を読めない。`, 'そのファイルの権限を確かめてから、もう一度実行する。');

  const targetDirAbs = isDir(targetAbs) ? targetAbs : path.dirname(targetAbs);
  const { projectDir: projectAbs, repoRoot } = findProject(targetDirAbs, root);
  const projectFiles = walk(projectAbs, SKIP_DIRS);

  // たどる。
  const files = new Map(); // abs -> { role }
  targetFilesAbs.forEach((f) => files.set(f, { role: 'target' }));
  const edges = [];
  const apis = [];
  const importmapNames = new Set();
  const packages = new Set();
  const queue = targetFilesAbs.slice();
  const processed = new Set();
  const fileChunks = new Map();
  while (queue.length > 0) {
    const f = queue.shift();
    if (processed.has(f)) continue;
    processed.add(f);
    const ext = path.extname(f).toLowerCase();
    const isTarget = files.get(f).role === 'target';
    if (!texts.has(f)) {
      if (!(CODE_EXT.has(ext) || HTML_EXT.has(ext) || ext === '.json')) continue;
      try { texts.set(f, fs.readFileSync(f, 'utf8')); } catch (e) { files.get(f).unreadable = true; continue; }
    }
    const text = texts.get(f);
    if (!(CODE_EXT.has(ext) || HTML_EXT.has(ext))) { fileChunks.set(f, []); continue; }
    const split = splitFile(rel(f), text, parse5);
    fileChunks.set(f, split.chunks);
    split.importmap.forEach((n) => importmapNames.add(n));
    const found = [];
    for (const s of split.srcRefs) found.push({ kind: 'script-src', spec: s.spec, line: s.line });
    for (const ch of split.chunks) {
      const r = scanChunk(ch, lexerMod);
      found.push(...r.edges);
      for (const a of r.apis) apis.push({ file: rel(f), line: a.line, path: a.path, via: a.via });
    }
    for (const e of found) {
      const rec = { from: rel(f), line: e.line, kind: e.kind, spec: e.spec, status: null, to: [], searched: [], suffixMatches: 0 };
      const spec = e.spec;
      // URL と data: の指定は、ファイルをたどれないため。
      if (/^(https?:)?\/\//i.test(spec) || /^data:/i.test(spec)) rec.status = 'url';
      // ./ と ../ と / で始まらない指定を、node_modules のパッケージの名前と見分けるため。
      else if ((e.kind === 'import' || e.kind === 'dynamic-import' || e.kind === 'require') && !/^(\.\.?\/|\/)/.test(spec) && !/^\.\.?$/.test(spec)) {
        rec.status = 'package';
        if (e.kind !== 'require') packages.add(spec);
      } else if (!templateFree(spec)) rec.status = 'template';
      else {
        let r = resolveSpec(spec, f, projectAbs, root);
        rec.searched = r.searched;
        if (r.found.length === 0 && isTarget) {
          const s = suffixSearch(spec, projectAbs, root, projectFiles);
          rec.searched = rec.searched.concat(s.searched);
          if (s.found.length > 0) { r = { found: s.found, searched: rec.searched }; rec.suffixMatches = s.found.length; }
        }
        if (r.found.length === 0) rec.status = 'unresolved';
        else {
          rec.status = 'resolved';
          for (const t of r.found) {
            const inProject = !isTarget ? (!t.split(path.sep).includes('node_modules') && (t === projectAbs || t.startsWith(projectAbs + path.sep))) : true;
            if (isTarget && t.split(path.sep).includes('node_modules')) continue;
            if (!inProject) continue;
            rec.to.push(rel(t));
            if (!files.has(t)) { files.set(t, { role: 'traced' }); queue.push(t); }
          }
          if (rec.to.length === 0) rec.status = 'outside';
        }
      }
      edges.push(rec);
    }
  }
  // 画面が import した API の呼び出しの部品(api.members.list(...))の先の道筋の文字を集める。DB の道で、画面に値を渡すサーバーのコードを探すため。
  const callApis = [];
  for (const f of targetFilesAbs) callApis.push(...clientApiPaths(f, fileChunks.get(f) || [], edges, files, texts, root));
  // import の読み込み先のパッケージの名前から、importmap で URL に当てた名前を除く。
  const pkgList = [...packages].filter((n) => ![...importmapNames].some((k) => k === n || (k.endsWith('/') && n.startsWith(k)))).sort();

  // 前の実行の残り(語を持つファイル)。
  const residue = [];
  for (const [f] of files) {
    const t = texts.get(f);
    const hit = RESIDUE_WORDS.some((w) => (t && t.includes(w)) || path.basename(f).includes('.worst-case.'));
    if (hit) residue.push(rel(f));
  }

  // 問いを作る。
  const readOrder = [...files.keys()].filter((f) => texts.has(f)).sort((a, b) => (rel(a) < rel(b) ? -1 : 1));
  const candidates = [];
  let q1n = 0;
  for (const f of readOrder) {
    for (const c of findValueCandidates(rel(f), texts.get(f), fileChunks.get(f) || [])) {
      candidates.push({ id: `q1-${++q1n}`, file: rel(f), line: c.line, name: c.name });
    }
  }
  const questions = [];
  for (const c of candidates) {
    questions.push({ id: c.id, kind: 'q1', file: c.file, line: c.line, name: c.name, text: `このファイルのこの値(${c.file}:${c.line} の ${c.name})を、画面のコードが描く値として読むか`, evidenceOnYes: true });
  }
  let q2n = 0;
  // サーバーが値を埋める書き方かを問うファイルを、名前の順にそろえるため。
  const q2files = targetFilesAbs.filter((f) => TEMPLATE_EXT.has(path.extname(f).toLowerCase())).map(rel).sort();
  for (const f of q2files) questions.push({ id: `q2-${++q2n}`, kind: 'q2', file: f, text: `このファイル(${f})は、サーバーが値を埋める書き方を持つか`, evidenceOnYes: true });
  questions.push({ id: 'q3', kind: 'q3', text: '同じ形の行かカードを、データの行の数だけくり返して描くか', evidenceOnYes: true });

  // 準備の一式。
  const kitConfigs = findKits(root, request).map((c) => posix(path.relative(root, c)));
  const kit = { configs: kitConfigs, items: null };
  // 準備の一式は、e2e/ の直下の e2e.config.ts と info/準備情報.json(前の形は直下の 準備情報.json か tools/run-e2e.mjs)で見分ける。
  if (kitConfigs.length === 1) kit.items = inspectKit(path.resolve(root, kitConfigs[0]), root);

  const storage = findStorageState(projectAbs, targetDirAbs, root);

  const componentName = isDir(targetAbs) ? path.basename(targetAbs) : path.basename(targetAbs, path.extname(targetAbs));
  const scan = {
    version: 1,
    root: '.',
    request,
    // 一覧の順を一定にするため。
    targetFiles: targetFilesAbs.map(rel).sort(),
    // 読み込み先の一覧の順を一定にするため。
    tracedFiles: [...files.entries()].filter(([k, v]) => v.role === 'traced' && texts.has(k)).map(([k]) => rel(k)).sort(),
    // 読めなかったファイルの一覧の順を一定にするため。
    unreadableTraced: [...files.entries()].filter(([, v]) => v.unreadable).map(([k]) => rel(k)).sort(),
    projectDir: rel(projectAbs) || '.',
    repoRoot: repoRoot ? (rel(repoRoot) || '.') : null,
    componentName,
    edges,
    packages: pkgList,
    // 行の番号を 8 桁の 0 埋めにして文字で比べ、結果を毎回同じ順にするため。
    apiCandidates: apis.sort((a, b) => (a.file + ':' + String(a.line).padStart(8, '0') < b.file + ':' + String(b.line).padStart(8, '0') ? -1 : 1)),
    // 同じ入力から同じバイト列を書き、decide がサーバーのコードを同じ順で探すため。
    clientApiPaths: callApis.sort((a, b) => (a.file + ':' + String(a.line).padStart(8, '0') + a.path < b.file + ':' + String(b.line).padStart(8, '0') + b.path ? -1 : 1)),
    valueCandidates: candidates,
    templateQuestionFiles: q2files,
    // 残りの一覧の順を一定にするため。
    residue: residue.sort(),
    kit,
    storageState: storage,
  };
  fs.mkdirSync(args.tmp, { recursive: true });
  fs.writeFileSync(path.join(args.tmp, 'target-scan.json'), JSON.stringify(scan, null, 2) + '\n');
  fs.writeFileSync(path.join(args.tmp, 'target-questions.json'), JSON.stringify({ examples: 'references/問いの例.md', questions }, null, 2) + '\n');
  process.stdout.write(`書いた: target-scan.json(対象のファイル ${scan.targetFiles.length} 件、読み込み先 ${scan.tracedFiles.length} 件)、target-questions.json(問い ${questions.length} 件)\n`);
}

// ---- 答えの確かめ ----
function checkAnswers(args, questions, data) {
  const errs = [];
  const root = args.root;
  const list = Array.isArray(data && data.answers) ? data.answers : null;
  if (!list) { errs.push('外れ: answers: 配列でない'); return { errs, undecided: [] }; }
  const byId = new Map();
  list.forEach((a, i) => {
    if (!a || typeof a.id !== 'string') { errs.push(`外れ: answers[${i}].id: 文字でない`); return; }
    if (byId.has(a.id)) errs.push(`外れ: answers[${i}].id: ${a.id} が 2 回ある`);
    byId.set(a.id, { a, i });
  });
  const qids = new Set(questions.map((q) => q.id));
  for (const [id, { i }] of byId) if (!qids.has(id)) errs.push(`外れ: answers[${i}].id: 問い ${id} はない`);
  const undecided = [];
  for (const q of questions) {
    const rec = byId.get(q.id);
    if (!rec) { errs.push(`外れ: answers: 問い ${q.id} の答えがない`); continue; }
    const { a, i } = rec;
    if (!['はい', 'いいえ', '決まらない'].includes(a.answer)) { errs.push(`外れ: answers[${i}].answer: はい、いいえ、決まらない のどれでもない`); continue; }
    if (a.answer === '決まらない') { undecided.push(q.id + (q.file ? `(${q.file}${q.line ? ':' + q.line : ''})` : '')); continue; }
    if (a.answer === 'はい' || (a.evidence !== undefined && a.evidence !== null)) {
      const ev = a.evidence;
      if (!ev || typeof ev !== 'object') { errs.push(`外れ: answers[${i}].evidence: 根拠がない`); continue; }
      if (typeof ev.file !== 'string' || !Number.isInteger(ev.line) || ev.line < 1 || typeof ev.quote !== 'string') { errs.push(`外れ: answers[${i}].evidence: file、line(1 以上の整数)、quote の形でない`); continue; }
      if ([...ev.quote].length < 4) { errs.push(`外れ: answers[${i}].evidence.quote: 4 文字未満`); continue; }
      let lines;
      try { lines = fs.readFileSync(path.resolve(root, ev.file), 'utf8').split('\n'); } catch (e) { errs.push(`外れ: answers[${i}].evidence.file: ${ev.file} を読めない`); continue; }
      if (ev.line > lines.length) { errs.push(`外れ: answers[${i}].evidence.line: ${ev.file} は ${lines.length} 行しかない`); continue; }
      // 行末の CR を外して、根拠が実際の行にあることを確かめるため。
      if (!lines[ev.line - 1].replace(/\r$/, '').includes(ev.quote)) errs.push(`外れ: answers[${i}].evidence.quote: ${ev.file}:${ev.line} の行にその文字がない`);
    }
  }
  return { errs, undecided };
}
// facts.js(別の担当)があれば、形と根拠の確かめを facts.js に任せる。ないときは、この中の確かめだけで進む。
function verifyWithFacts(args, answersPath) {
  const facts = path.join(__dirname, 'facts.js');
  if (!isFile(facts)) return { used: false };
  const r = cp.spawnSync(process.execPath, [facts, 'target-answers', answersPath, '--tmp', args.tmp], { encoding: 'utf8', cwd: args.root });
  return { used: true, status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

// ---- 測る設定の引数(measure-breaks.js --config-from が読む値。絶対パスは / 区切り) ----
function measureFields(out, scan, req, root) {
  const abs = (p) => posix(path.resolve(root, p));
  const m = {};
  const targetIsFile = scan.targetFiles.length === 1 && !isDir(path.resolve(root, req.targetPath));
  if (out.route === 'DB') m.db = abs(scan.targetFiles[0]);
  else if (out.route === 'API') {
    m.url = req.devUrl; m.api = out.apiPath;
    if (out.storageStatePath && out.storageStatePath !== 'なし') m.storageState = abs(out.storageStatePath);
    if (targetIsFile) m.file = abs(scan.targetFiles[0]);
  } else if (req.devUrl) {
    m.url = req.devUrl;
    if (targetIsFile) m.file = abs(scan.targetFiles[0]);
  } else {
    // 拡張子 .html と .htm のファイルを、測るページとして選ぶため。
    const isHtml = (f) => /\.html?$/i.test(f);
    const page = (targetIsFile && isHtml(scan.targetFiles[0]) ? [scan.targetFiles[0]] : [...out.entryFiles.filter(isHtml), ...scan.targetFiles.filter(isHtml)])[0];
    if (!page && !req.dataOnly) abort('測るページを決められない。', '開発サーバーを起動して、その URL を依頼の文に添えて、もう一度実行する。');
    if (page) {
      const proj = path.resolve(root, scan.projectDir);
      const pa = path.resolve(root, page);
      const rootDir = pa.startsWith(proj + path.sep) ? proj : path.dirname(pa);
      m.root = posix(rootDir);
      // 測るのは、切り替えを組み込んだ <書く先のパス>/<部品の名前>.worst-case.html。書く先のパスは confirmed-input.json にあるので、page は --config-from が決める。
      if (out.project === 'プロジェクトがない') { m.worstCaseHtml = out.componentName + '.worst-case.html'; m.base = posix(root); }
      else m.page = posix(pa);
    }
  }
  if (req.scope) m.scope = req.scope;
  if (req.width) m.width = req.width;
  if (req.maxWidth) m.maxWidth = req.maxWidth;
  return m;
}

// ---- 決める ----
function decide(args) {
  const scan = readJson(path.join(args.tmp, 'target-scan.json'), 'target-scan.json');
  const qdoc = readJson(path.join(args.tmp, 'target-questions.json'), 'target-questions.json');
  const answersPath = path.join(args.tmp, 'target-answers.json');
  // 直せる外れは、終了コード 0 と「外れ:」の行で返す(確かめの step が、その行で答えを決める step へ戻るため)。
  if (!isFile(answersPath)) { process.stdout.write('外れ: target-answers.json: ファイルがない\n'); process.exit(0); }
  const data = readJson(answersPath, 'target-answers.json');
  const f = verifyWithFacts(args, answersPath);
  // facts.js の直せる外れ(1)と、2 回直しても外れた(3 と「止まる:」の行)は、終了コード 0 と頭の語の行(「外れ:」、「進展なし:」)で返す。決まらない(3 と「決まらない:」の行)と呼び出しの誤りは、そのまま返す。
  if (f.used && f.status !== 0) {
    const soft = f.status === 1 || (f.status === 3 && /^止まる: /m.test(f.stdout));
    process.stdout.write(soft ? f.stdout.replace(/^止まる: /mg, '進展なし: ') : f.stdout); process.stderr.write(f.stderr);
    process.exit(soft ? 0 : f.status === null ? 2 : f.status);
  }
  const { errs, undecided } = checkAnswers(args, qdoc.questions, data);
  if (errs.length > 0) { process.stdout.write(errs.join('\n') + '\n'); process.exit(0); }
  if (undecided.length > 0) { process.stdout.write(`決まらない: ${undecided.join('、')}\n`); process.exit(3); }
  const ans = new Map(data.answers.map((a) => [a.id, a.answer]));
  const yes = (id) => ans.get(id) === 'はい';
  const root = args.root;
  const req = scan.request;
  const rel = (p) => posix(path.relative(root, p));

  const targetSet = new Set(scan.targetFiles);
  const q2yes = new Set(qdoc.questions.filter((q) => q.kind === 'q2' && yes(q.id)).map((q) => q.file));
  const yesCands = qdoc.questions.filter((q) => q.kind === 'q1' && yes(q.id) && !q2yes.has(q.file));
  // データのファイルを、名前の順の一覧で決めるため。
  const dataFilesAll = [...new Set(yesCands.map((q) => q.file))].sort();
  const dataFiles = dataFilesAll.filter((fl) => !targetSet.has(fl));
  const targetHasData = dataFilesAll.some((fl) => targetSet.has(fl));

  // 前の実行の残り。
  const residueHit = scan.residue.filter((fl) => targetSet.has(fl) || dataFilesAll.includes(fl));
  if (residueHit.length > 0) abort(`${residueHit.join('、')} に、前の実行の切り替えか、点検用のデータの読み込みが残っている。`, '前の実行が書き換えた箇所を元に戻し、前の実行が写した `worst-case-switch.js` と前の実行が書いた点検用のデータのファイルを消してから、もう一度実行する。');
  if (dataFiles.length >= 2) abort(`ふだんのデータのファイルが 2 つ以上ある(${dataFiles.join('、')})。`, '点検する画面が読むふだんのデータのファイルを 1 つにしてから、もう一度実行する。');

  // 切り替えを置く場所の候補を、名前の順の一覧にするため。
  const entriesOf = (df) => [...new Set(scan.edges.filter((e) => e.status === 'resolved' && e.to.includes(df)).map((e) => e.from))].sort();
  // 末尾の一致が 2 つ以上ある読み込み先は、置く場所が決まらないため。
  const suffixMulti = scan.edges.filter((e) => e.suffixMatches >= 2);
  const entries = dataFiles.length === 1 ? entriesOf(dataFiles[0]) : [];
  if (entries.length >= 2) abort(`${entries.join('、')} が 2 つ以上あり、切り替えを置く場所を 1 つに決められない。`, '入口か公開用のフォルダの読み込み先を 1 つにしてから、もう一度実行する。');
  // 中止の文面に挙げるファイルの順を一定にするため。
  if (suffixMulti.length > 0) abort(`${[...new Set(suffixMulti.flatMap((e) => e.to))].sort().join('、')} が 2 つ以上あり、切り替えを置く場所を 1 つに決められない。`, '入口か公開用のフォルダの読み込み先を 1 つにしてから、もう一度実行する。');

  const out = {
    version: 1,
    route: null, dataFile: null, dataVar: null, project: null, projectDir: scan.projectDir, repoRoot: scan.repoRoot, componentName: scan.componentName,
    entryFiles: [], e2eTestDirs: null, kitDir: null, kitLayout: null, kitMigrate: [], reportsDir: null, screensDir: null, apiPath: null, storageStatePath: null,
    // 後の手順で使う一覧の順を一定にするため。
    targetFiles: scan.targetFiles, tracedFiles: scan.tracedFiles, serverTemplateFiles: [...q2yes].sort(), serverCode: [], packages: scan.packages,
  };
  // 崩れのレポートは、依頼で聞かずに e2e/ の reports/ に書く。一式が 1 つ見つかったとき(道がブラウザ側か API でも)はその一式の reports/、ないときは <リポジトリのいちばん上か、ないときはプロジェクトのフォルダ>/e2e/reports とする。
  const kitOne = scan.kit.configs.length === 1 && scan.kit.items ? scan.kit.items : null;
  out.reportsDir = posix(e2ePath(kitOne ? kitOne.dir : path.join(scan.repoRoot || scan.projectDir, 'e2e'), 'reports/').replace(/\/$/, ''));
  if (kitOne) { out.kitLayout = kitOne.layout; out.kitMigrate = kitOne.migrate; }
  const finish = () => {
    out.measure = measureFields(out, scan, req, root);
    // AI が読み直す範囲の一覧の順を一定にするため。
    out.readFiles = [...new Set([...scan.targetFiles, ...scan.tracedFiles.filter((t) => !scan.unreadableTraced.includes(t)), ...(out.dataFile ? [out.dataFile] : [])])].sort();
    fs.writeFileSync(path.join(args.tmp, 'target.json'), JSON.stringify(out, null, 2) + '\n');
    process.stdout.write(`書いた: target.json(点検の道: ${out.route}、ふだんのデータのファイル: ${out.dataFile || 'なし'}、プロジェクト: ${out.project})\n`);
  };

  if (dataFilesAll.length > 0) {
    // 行の番号の順に並べ、先頭の宣言を変数にするため。
    const first = yesCands.filter((q) => q.file === (dataFiles[0] || dataFilesAll[0])).sort((a, b) => a.line - b.line)[0];
    // JSON には変数の名前がないため。
    out.dataVar = first && !/\.json$/i.test(first.file) ? first.name : null;
  }
  if (dataFiles.length === 1) {
    if (entries.length === 0) abort(`${req.targetPath} に、切り替えを置く場所を決められない。`, 'ふだんのデータを読み込む箇所か、ふだんのデータを持つ部品のパスを確かめてから、もう一度実行する。');
    out.dataFile = dataFiles[0]; out.project = 'プロジェクトがある'; out.entryFiles = entries;
  } else if (targetHasData) {
    out.project = 'プロジェクトがない';
  }
  const browserSide = out.project !== null;
  if (browserSide) {
    if (!req.dataOnly && !req.devUrl && scan.packages.length > 0) abort(`${req.targetPath} は、パッケージの名前で ${scan.packages.join('、')} を import するので、開発サーバーがないと画面を開いて測れない。`, '開発サーバーを起動して、その URL を依頼の文に添えて、もう一度実行する。');
    out.route = 'ブラウザ側';
    return finish();
  }

  // 値がブラウザ側にない画面。
  const unresolved = scan.edges.filter((e) => e.status === 'unresolved');
  const kitInfo = scan.kit;
  const kitComplete = kitInfo.configs.length === 1 && kitInfo.items && kitInfo.items.missing.length === 0;
  // API のパスの一覧を名前の順にそろえ、1 つに決まるかを見るため。
  const apiPaths = [...new Set(scan.apiCandidates.map((a) => a.path))].sort();
  const apiCond = !!req.devUrl && apiPaths.length > 0;
  if (unresolved.length > 0 && q2yes.size === 0 && !kitComplete && !apiCond) {
    const names = [...new Set(unresolved.map((e) => e.spec))];
    const searched = [...new Set(unresolved.flatMap((e) => e.searched))];
    abort(`${names.join('、')} を見つけられない(探したパス: ${searched.join('、')})。`, `${searched.join('、')} に、そのファイルを置くか写してから、もう一度実行する。`);
  }
  if (kitComplete) {
    out.route = 'DB';
  } else if (apiCond) {
    out.route = 'API';
  } else {
    if (kitInfo.configs.length !== 1) abort(`設定のファイル e2e.config.ts が ${kitInfo.configs.length} 個あり、一式のフォルダを 1 つに決められない。`, '一式のフォルダを依頼の文に書いてから、もう一度実行する。');
    abort(`${req.targetPath} の画面の値がブラウザ側のファイルになく、テスト用の DB に行を入れる E2E のテストの準備の一式のうち、${kitInfo.items.missing.join('、')} がなく、開発サーバーの API から行を取る画面でもない。`, `${kitInfo.items.missing.join('、')} をプロジェクトに用意するか、開発サーバーの URL を依頼の文に添えるか、ふだんのデータをファイルで持つ画面のパスを確かめてから、もう一度実行する。`);
  }

  if (out.route === 'API') {
    out.project = 'プロジェクトがある';
    if (apiPaths.length >= 2) abort(`対象が描く行を返す API が 2 つ以上ある(${apiPaths.join('、')})。`, '点検する画面が行を取る API を 1 つにしてから、もう一度実行する。');
    if (req.dataOnly) abort('API の道は、点検用のデータと切り替えを作らないので、作る範囲「点検用のデータと切り替えだけ」で作るものがない。', '作る範囲を「すべての流れ」にするか、ふだんのデータをファイルで持つ画面のパスを確かめてから、もう一度実行する。');
    const st = scan.storageState.path;
    if (st && !isFile(path.resolve(root, st))) abort(`ログインの状態のファイル ${st} がない。`, 'プロジェクトの E2E の準備(global setup など)を実行して、ログインの状態のファイルを作ってから、もう一度実行する。');
    out.apiPath = apiPaths[0];
    out.storageStatePath = st || 'なし';
    return finish();
  }

  // DB の道。
  out.project = 'プロジェクトがある';
  const kit = kitInfo.items;
  out.kitDir = kit.dir;
  out.e2eTestDirs = kit.testsDirs;
  out.screensDir = posix(e2ePath(kit.dir, 'screens/<画面>/', { 画面: scan.componentName }).replace(/\/$/, ''));
  if (isDir(path.resolve(root, req.targetPath))) abort('DB に入れる道では、対象のパスがフォルダで、点検する画面のファイルを 1 つに決められない。', '点検する画面のファイルのパスを書いて、もう一度実行する。');
  if (req.dataOnly) abort('DB の道は、点検用のデータと切り替えのファイルを作らないので、作る範囲「点検用のデータと切り替えだけ」で作るものがない。', '作る範囲を「すべての流れ」にするか、ふだんのデータをファイルで持つ画面のパスを確かめてから、もう一度実行する。');
  const kitAbs = path.resolve(root, kit.dir);
  const left = [];
  for (const fl of walk(kitAbs, new Set(['node_modules', '.git']))) {
    const r = rel(fl);
    if (path.basename(fl).includes('worst-case')) { left.push(r); continue; }
    const k = posix(path.relative(kitAbs, fl));
    // 前の形では prep と services、新しい形では lib の下だけで、前の実行が足した関数を探すため。
    if ((kit.layout === '前の形' ? /^(prep|services)\// : /^lib\//).test(k)) { try { if (DB_LEFTOVER_WORDS.test(fs.readFileSync(fl, 'utf8'))) left.push(r); } catch (e) { /* 読めないファイルは数えない */ } }
  }
  // 前の形の一式に、前のスキルの点検が残した主キーの控え(.e2e/worst-case/inserted-keys.json)があるときは、残りとして挙げ、新しい置き場へ移す手順を出す。移した控えは、次の実行の点検のテストが、初めにその主キーで点検用の行を消す。
  const oldKeys = path.join(kitAbs, '.e2e', 'worst-case', 'inserted-keys.json');
  if (kit.layout === '前の形' && isFile(oldKeys)) abort(`${rel(oldKeys)} に、前の実行の点検用の行の主キーの控えが残っている。`, `${rel(oldKeys)} を ${posix(path.join(e2ePath(kit.dir, 'work/worst-case/**'), 'inserted-keys.json'))} に移してから、もう一度実行する。次の実行の点検のテストが、初めにその主キーで点検用の行を消す。`);
  // 中止の文面に挙げるファイルの順を一定にするため。
  if (left.length > 0) abort(`${[...new Set(left)].sort().join('、')} に、前の実行の点検のテストか、点検用の関数が残っている。`, `前の実行が書いた点検のテスト(\`*.worst-case.*.e2e.ts\`)と、${kit.layout === '前の形' ? '`prep/` と `services/`' : '`lib/`'} に足した点検用の関数とサービス \`worstCase\` を消してから、もう一度実行する。`);

  // 画面に値を渡すサーバーのコードと SQL。
  // 探す範囲は、リポジトリのいちばん上(ないときはプロジェクトのフォルダ)の下の全体とする。画面が frontend/ にあり、サーバーが backend/ にあるアプリも探せるようにするため。
  const searchAbs = path.resolve(root, scan.repoRoot || scan.projectDir);
  const name = scan.componentName;
  const sameName = [];
  const serverCode = [];
  const targetAbsSet = new Set(scan.targetFiles.map((t) => path.resolve(root, t)));
  const screenSet = new Set([...scan.targetFiles, ...scan.tracedFiles].map((t) => path.resolve(root, t)));
  const baseName = path.basename(req.targetPath);
  const routes = [...new Set([...scan.apiCandidates, ...(scan.clientApiPaths || [])].flatMap((a) => routeWords(a.path)))];
  const routed = (t) => { const lits = routeLiterals(t); return routes.some((w) => lits.has(w)); };
  const scriptTexts = new Map();
  const models = new Map();
  const sqlFiles = [];
  for (const fl of walkServer(searchAbs, kitAbs)) {
    const ext = path.extname(fl).toLowerCase();
    // 対象のファイル自体がサーバーの言語のファイル(画面の HTML を返す server.mjs など)のときは、そのファイルを、画面と同じ名前のサーバー側のスクリプトに数える。
    if (targetAbsSet.has(fl) && !SERVER_EXT.has(ext)) continue;
    let t = null;
    if (SERVER_EXT.has(ext) || ext === '.sql' || TEMPLATE_EXT.has(ext)) { try { t = fs.readFileSync(fl, 'utf8'); } catch (e) { t = null; } }
    if (t !== null && ext === '.py') modelTables(t, models);
    if (SERVER_EXT.has(ext) && path.basename(fl, ext) === name) { sameName.push(rel(fl)); scriptTexts.set(rel(fl), t || ''); }
    // 画面のファイルと、画面が読み込むファイル(API の呼び出しの部品)は、経路を決める書き方の道筋を持っても、サーバー側のスクリプトに数えない。
    if (t !== null && SERVER_EXT.has(ext) && !screenSet.has(fl) && routed(t)) { sameName.push(rel(fl)); scriptTexts.set(rel(fl), t); }
    // 名前に auth、seed、secret、credential、password を含むファイルは、サーバーのコードの候補に入れない。スキルの手順が候補を全文読むので、パスワードを読む道を作らないため。
    if (t === null || SECRET_PATH.test(posix(path.relative(searchAbs, fl)))) continue;
    // .test. と .spec. のファイルは、サーバーのコードの候補に入れない(テストのフォルダの下は walkServer が除く)。画面に値を渡すコードでないため。
    if (/\.(test|spec)\./.test(path.basename(fl))) continue;
    if (ext === '.sql') sqlFiles.push({ fl, t });
    else if (t.includes(name) || t.includes(baseName)) serverCode.push(rel(fl));
  }
  if (!yes('q3')) abort('入れた行のうち、画面に出るのは 1 件だけなので、点検できない。', '行を並べて出す画面のパスを書いて、もう一度実行する。');
  // 同じ名前のファイルも、経路の道筋も持たないアプリ(経路を別の書き方で決めるアプリ)は、調べて合わせるサブエージェントが target-fix.json に書いたサーバー側のスクリプトを使う。まだ書いていないときは、調べて合わせるに回す。
  if (sameName.length === 0) {
    const fixed = fixedServerScripts(args, searchAbs, kitAbs, screenSet);
    if (!fixed) route(`${req.targetPath} と同じ名前か、画面が呼ぶ API のパスを持つサーバー側のスクリプトが 0 件で、画面に値を渡すサーバーのコードを見つけられない。`);
    for (const r of fixed) {
      const t = fs.readFileSync(path.resolve(root, r), 'utf8');
      sameName.push(r);
      scriptTexts.set(r, t);
      serverCode.push(r);
      if (path.extname(r).toLowerCase() === '.py') modelTables(t, models);
    }
  }
  // SQL のファイルは、部品の名前か、サーバー側のスクリプトが使う表の名前を持つものだけを候補にする。画面と関係のない表の SQL を読まないため。
  const tables = new Set();
  for (const t of scriptTexts.values()) for (const tb of usedTables(t, models)) tables.add(tb);
  for (const s of sqlFiles) if (sqlUsesTable(s.t, tables)) serverCode.push(rel(s.fl));
  // 参照の一覧の順を一定にするため。
  out.serverCode = [...new Set(serverCode)].sort();
  // 同じ名前と API のパスの両方で見つかったファイルを 1 回だけ示すため。
  out.serverScripts = [...new Set(sameName)].sort();
  return finish();
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  try {
    if (args.mode === 'collect') await collect(args);
    else decide(args);
  } catch (e) {
    if (e instanceof Abort) {
      // 中止の理由とユーザーが次にすることは、全スキル共通の決まりの中止の表示に写すため、標準エラーに 2 行で出す。
      process.stderr.write(`理由: ${e.reason}\nユーザーが次にすること: ${e.next}\n`);
      process.exit(2);
    }
    if (e instanceof Route) {
      // 調べて合わせるに回す止まり方を、終了コード 0 と頭の行「回す: 調べて合わせる」で呼び出す側に伝えるため。
      process.stdout.write(['回す: 調べて合わせる', `理由: ${e.reason}`, ...e.lines].join('\n') + '\n');
      process.exit(0);
    }
    throw e;
  }
}
main().catch((e) => { process.stderr.write(`失敗: ${e.stack || e.message}\n`); process.exit(2); });
