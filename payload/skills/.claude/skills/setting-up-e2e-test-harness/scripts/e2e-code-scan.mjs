#!/usr/bin/env node
// 目的: E2E の土台、テストのデータ、テストの実行の 3 つのスキルの確かめが、同じやり方で TypeScript のコード、表の定義、秘密の値を読むための部品。3 つのスキルが同じ中身の写しを持つ
// 引数: なし(確かめのスクリプトが読む)
// 読むもの: 呼び出し元が関数に渡すファイルと値
// 書くもの: なし
// 終了コード: なし(読み込むだけの部品)
import { e2ePath, withPublicPrefix, tryFileOwner, TRY_UNKNOWN } from './e2e-layout.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { caseJsonPath, loadCaseFile, caseTable, planTable, matchTables, planFile, matchFile, placeFile, startOf as startOfShared, readJson as readJsonShared, heldMap, rolesForName, loadRoleMap, roleMapLine, NO_ROLE_MAP_REASON, rowsOf, screenUrlMap, middleUrlsOf } from './test-cases.mjs';
import { pathToFileURL } from 'node:url';

export const INFO = e2ePath('.', 'info/準備情報.json');

export const PROPOSAL = 'テストケースの修正の提案';

export const RESULTS = e2ePath('.', 'work/results/**');

export class Unreadable extends Error {}

export const list = (d) => { try { return fs.readdirSync(d); } catch (e) { throw new Unreadable(`読めない: ${d}(${e.code})`); } };

// 依存の部品と npm の写しと git の中身と、ログインの状態を持つ sessions は、秘密の値を探す範囲から外すために飛ばす。
export const SKIP = /(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$/;

// 要るデータの行から、ほかの工程の行を除いて返す。準備情報はアプリに 1 つで、先に準備した工程の行もデータ.requiredData に残るため。
// ほかの工程の行は、cases/<ほかの工程>/テストケースの場所.json が指すテストケースの JSON の前提条件から作った、文と ID の組に合い、いまの工程の組に合わない行とする。
// どの工程の組にも合わない行は残し、needs の違反にする。ほかの工程の JSON を読めないときも、その工程の行を残す。
export const sameFile = (a, b) => { const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } }; return real(a) === real(b); };

// ID の重なりと並びによらず、同じ名前と ID の組を同じキーにするため
export const needKey = (name, ids) => JSON.stringify([name, [...new Set(ids)].sort()]);

// 読むファイルの拡張子と、読むフォルダ(この中は node_modules と sessions も読む)。
// .ts のほかの .mts、.js のような部品からの呼び出しも見るため
export const CODE_EXT = /\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;

// 読むフォルダは、assets/e2e-layout.json の定義の置き場から作り、末尾の / を外す。cases は、工程のフォルダの 1 つ上のフォルダとする。
export const URL_ROOTS = [e2ePath('.', 'lib/'), path.dirname(e2ePath('.', 'cases/<工程>/', { 工程: '工程' })), e2ePath('.', 'work/.e2e/try-files/**')].map((p) => p.replace(/\/$/, ''));

// 画面の操作の受け手の名前(e2e の fixture の名前と、ブラウザの大域の名前)と、location を持つ大域の名前。
export const SCREEN = ['app', 'page', 'window', 'location'];

export const GLOBALS = ['window', 'document', 'globalThis', 'self'];

// 読んでよいパッケージ(node の組み込みと、e2e と、そのエンジン)。
// 確かめられない node_modules の部品から画面を開く抜け道をふさぐため
export const PACKAGES = /^(node:|e2e(\/|$)|@e2e-dev\/web(\/|$))/;

// コメントを空白に置き換える。strings が true のときは、文字列と正規表現のリテラルの中身も空白にする。テンプレートの文字列の ${…} の中はコードとして残す。
// 字の位置と行の番号が変わらないように、改行を残す。
export function blankCode(s, strings = false) {
  let out = '';
  let q = '';
  let cls = false;
  let prev = '';
  let word = '';
  const outer = [];
  let depth = 0;
  const REGEX_BEFORE = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', 'return']);
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\') { out += strings ? ' '.repeat(Math.min(2, s.length - i)) : c + (s[i + 1] ?? ''); i++; continue; }
      if (q === '`' && c === '$' && s[i + 1] === '{') { out += '${'; i++; outer.push(depth); depth = 0; q = ''; prev = '{'; continue; }
      if (q === '/' && c === '[') cls = true;
      else if (q === '/' && c === ']') cls = false;
      else if ((q === '/' && c === '/' && !cls) || (q !== '/' && c === q) || (q === '/' && c === '\n')) { q = ''; out += c; prev = ')'; continue; }
      out += strings && c !== '\n' ? ' ' : c;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { q = c; out += c; word = ''; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') { out += ' '; i++; } i--; continue; }
    if (c === '/' && s[i + 1] === '*') {
      const e = s.indexOf('*/', i + 2);
      const j = e < 0 ? s.length : e + 2;
      // 改行のほかの字を空白にして、行の番号を変えずにコメントを消すため
      out += s.slice(i, j).replace(/[^\n]/g, ' ');
      i = j - 1;
      continue;
    }
    if (c === '/' && REGEX_BEFORE.has(prev)) { q = '/'; cls = false; out += c; word = ''; continue; }
    if (c === '{') depth++;
    if (c === '}') {
      if (depth === 0 && outer.length > 0) { depth = outer.pop(); q = '`'; out += c; continue; }
      depth--;
    }
    out += c;
    // 直前の字か語を覚えて、行の頭と return のあとと記号のあとの / を正規表現の始まりと見るため
    if (c === '\n') { prev = ''; word = ''; } else if (/[\w$]/.test(c)) { word += c; prev = word; } else if (!/\s/.test(c)) { prev = c; word = ''; } else word = '';
  }
  return out;
}

// 呼び出しの括弧の中(開き括弧の位置から、対応する閉じ括弧まで)を、文字列の中身を空白にした字で数えて返す。
export function argsSpan(bare, open) {
  let d = 0;
  for (let k = open; k < bare.length; k++) {
    if (bare[k] === '(') d++;
    else if (bare[k] === ')' && --d === 0) return [open, k + 1];
  }
  return [open, bare.length];
}

// 位置 end(. か [ の位置)の前の、. でつないだ名前の列を返す(例: window.location の [ 'window', 'location' ])。
// 前が ) か ] のとき(呼び出しの結果を受け手にする形)は null を返す。前に名前がないときは空の配列を返す。
export function chainBefore(s, end) {
  const names = [];
  let k = end;
  for (;;) {
    // . の前後の空白を許すため
    while (k > 0 && /\s/.test(s[k - 1])) k--;
    if (s[k - 1] === '?') k--;
    // 呼び出しの結果を受け手にする形を、名前で見分けられない受け手として返すため
    if (names.length === 0 && /[)\]]/.test(s[k - 1] ?? '')) return null;
    // 位置の前の名前を取り出して、受け手の名前を知るため
    const m = s.slice(0, k).match(/[A-Za-z_$][\w$]*$/);
    if (!m) return names;
    names.unshift(m[0]);
    k -= m[0].length;
    // . の前の空白を許すため
    while (k > 0 && /\s/.test(s[k - 1])) k--;
    if (s[k - 1] !== '.' || s[k - 2] === '.') return names;
    k--;
  }
}

// ファイルの中で画面の操作の受け手を指す名前の集まりを返す。SCREEN の名前と、画面の受け手から分割代入か代入で受けた名前と、
// 分割代入で fixture の app か page を別の名前で受けた名前(({ app: ui }) の ui)を入れ、リテラル(文字列、数、テンプレート、配列、オブジェクト、true、false、null)で宣言した SCREEN の名前(const location = '受付')を外す。
export function screenNames(s) {
  const names = new Set(SCREEN);
  const decls = [];
  // 受け手を別の名前で受けた形(const ui = app)と、受け手の名前を別の値で宣言した形(const location = '受付')を見つけるため
  for (const m of s.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?([^;\n]*)/g)) decls.push({ name: m[1], init: m[2] });
  const destr = [];
  // const { open } = app と、引数の分割の ({ app: ui }) を見つけるため
  for (const m of s.matchAll(/\{([^{}]*)\}\s*(=(?![=>])\s*(?:await\s+)?([A-Za-z_$][\w$.]*)?|\)\s*=>|\)\s*\{|,)/g)) destr.push({ body: m[1], src: m[3] ?? '' });
  // 式の頭の名前が受け手の名前で、関数の呼び出しでないときだけ、受け手から受けた値とするため
  const fromScreen = (expr) => { const root = expr.match(/^\s*([A-Za-z_$][\w$]*)/)?.[1]; return Boolean(root) && names.has(root) && !/^\s*[A-Za-z_$][\w$]*\s*\(/.test(expr); };
  for (let pass = 0; pass < 3; pass++) {
    for (const d of decls) {
      if (fromScreen(d.init)) names.add(d.name);
      // const location = '受付' の location を画面の location と見ず、const page = await context.newPage() の page を受け手のままにするため
      else if (SCREEN.includes(d.name) && /^\s*(['"`\d[{]|true\b|false\b|null\b)/.test(d.init)) names.delete(d.name);
    }
    for (const d of destr) {
      for (const part of d.body.split(',')) {
        // 分割代入の項目のキーと、: のあとの名前を取り出して、受けた名前を知るため
        const m = part.trim().match(/^([A-Za-z_$][\w$]*)\s*(?::\s*([A-Za-z_$][\w$]*))?/);
        if (!m) continue;
        if ((d.src && fromScreen(d.src)) || ['app', 'page'].includes(m[1])) names.add(m[2] ?? m[1]);
      }
    }
  }
  return names;
}

// 名前の列(chainBefore の値)が、画面の操作の受け手かを見る。null(呼び出しの結果を受け手にする形)は、受け手を決められないので画面の受け手とする。
export function isScreen(chain, names) {
  if (chain === null) return true;
  if (chain.length === 0) return false;
  return names.has(chain[0]) || chain.slice(1).some((n) => n === 'app' || n === 'page');
}

// 画面を開く呼び出しを集める。拾う形: 受け手が画面の操作の受け手(isScreen)の .open、.goto、.navigate、.visit と、その名前の 1 つの文字列のリテラルの添字([ 'open' ])の呼び出しと、
// 画面の受け手から受けた名前の open( と goto( と、location.assign(、location.replace((location は、前に名前がないか、画面の受け手か GLOBALS の名前のあと)。
// 違反として拾う形: 画面の受け手の open、goto ほかの呼び出しでない参照、分割代入で画面の受け手から open、goto、location を受ける形、
// 画面の受け手の、添字が 1 つの文字列のリテラルでない呼び出し、history.pushState(、history.replaceState(、location を左辺に持つ代入(宣言を除く)、.setContent(、.route(、
// 文字列のリテラルの中に location か goto( か open( を持つ evaluate( と addInitScript(。コメントと、文字列と正規表現のリテラルの中は拾わない。
// 戻り値: { at, line, url, raw } の配列。url は、第 1 引数が文字列のリテラルだけで(末尾のカンマと、頭の process.env.<名前> + と ${process.env.<名前>} は許す)、
// ${…} の中に引用符と ? と # と & を持たないときだけ、${…} を \u0000 に置き換えた字を持つ。それ以外は null。
export function findOpenCalls(text) {
  const s = blankCode(text);
  const bare = blankCode(text, true);
  const lines = text.split('\n');
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const lineText = (i) => lines[lineOf(i) - 1].trim();
  const out = [];
  const bad = (i, raw) => out.push({ at: i, line: lineOf(i), url: null, raw });
  const code = (i) => bare[i] === s[i];
  const names = screenNames(s);
  const locScreen = (i) => { const c = chainBefore(s, i); return c !== null && (c.length === 0 ? names.has('location') : names.has(c[0]) || GLOBALS.includes(c[0])); };
  const N = 'open|goto|navigate|visit';
  // .open、.goto、.navigate、.visit と、その名前の 1 つの文字列の添字と、前に . のない open と goto と、location.assign と location.replace を拾い、受け手で選ぶため
  const re = new RegExp(`\\.\\s*(?:${N})(?![\\w$])|\\[\\s*(['"\`])(?:${N})\\1\\s*\\]|(?<![.\\w$])(?:open|goto)(?![\\w$])|\\blocation\\s*\\.\\s*(?:assign|replace)(?![\\w$])`, 'g');
  // URL の頭の process.env.<名前> + を外したパスで照らすため
  const ENV = /^process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\+\s*/;
  let m;
  while ((m = re.exec(s))) {
    if (!code(m.index)) continue;
    const head = m[0][0];
    if (head === '.' || head === '[') { if (!isScreen(chainBefore(s, m.index), names)) continue; }
    // データの項目の location の replace を違反にしないため
    else if (/^location/.test(m[0])) { if (!locScreen(m.index)) continue; }
    else if (!names.has(m[0])) continue;
    let at = m.index + m[0].length;
    // 括弧と引数の前の空白を許すため
    const skip = () => { while (/\s/.test(s[at] ?? '')) at++; };
    skip();
    // オブジェクトのキーの open と goto を呼び出しと見ないため
    if (/^(open|goto)$/.test(m[0]) && /^\??\s*:(?!:)/.test(s.slice(at))) continue;
    if (s[at] !== '(') { bad(m.index, lineText(m.index)); continue; }
    at++;
    skip();
    const env = s.slice(at).match(ENV);
    if (env) at += env[0].length;
    const q = s[at];
    let end = -1;
    if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
    // テンプレートの文字列の頭の ${process.env.<名前>} を外したパスで照らすため
    const lit = end < 0 ? '' : s.slice(at + 1, end).replace(/^\$\{\s*process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\}/, '');
    // 値の入る区切りに、引用符や ? や # や & で式を入れていないかを見るため
    const holes = q === '`' ? [...lit.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]) : [];
    // 第 2 引数と、式を続けた URL を違反にし、複数行の呼び出しの末尾のカンマを許すため
    if (end < 0 || !/^\s*,?\s*\)/.test(s.slice(end + 1)) || holes.some((h) => /['"`?#&]/.test(h))) { bad(m.index, s.slice(at).split('\n')[0].replace(/\)\s*;?\s*$/, '').trim()); continue; }
    // ${…} を \u0000 に置き換えて、値の入る区切りを型の :<名前> に当てるため
    out.push({ at: m.index, line: lineOf(m.index), url: q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit, raw: lit });
  }
  // 組み立てた添字で画面を開く呼び出し(app[m]( の形)を見つけるため
  for (const x of s.matchAll(/\[([^\]\n]*)\]\s*\(/g)) {
    // 文字列の中の字と、上の正規表現で拾った 1 つの文字列の添字を数えないため
    if (!code(x.index) || /^\s*(['"`])[^'"`]*\1\s*$/.test(bare.slice(x.index + 1, x.index + 1 + x[1].length))) continue;
    if (isScreen(chainBefore(s, x.index), names)) bad(x.index, lineText(x.index));
  }
  // location の値を変えて画面を移す形を見つけるため
  for (const x of s.matchAll(/\blocation\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g)) {
    // 宣言(const location =)を除き、ローカルの変数の location への代入を違反にしないため
    if (code(x.index) && !/\b(?:const|let|var)\s+$/.test(s.slice(0, x.index)) && locScreen(x.index)) bad(x.index, lineText(x.index));
  }
  // 添字で location を変える形(window['location'] =)を見つけるため
  for (const x of s.matchAll(/\[\s*(['"`])location\1\s*\]\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g)) {
    const c = chainBefore(s, x.index);
    if (code(x.index) && (c === null || names.has(c[0]) || GLOBALS.includes(c[0]))) bad(x.index, lineText(x.index));
  }
  // 履歴と画面の中身と通信を差し替えて画面を移す形を見つけるため
  for (const r of [/\bhistory\s*\.\s*(?:pushState|replaceState)\s*\(/g, /\.\s*(?:setContent|route)\s*\(/g]) {
    for (const x of s.matchAll(r)) if (code(x.index)) bad(x.index, lineText(x.index));
  }
  // ブラウザの中で動かす字で画面を動かす呼び出しを見つけるため
  for (const x of s.matchAll(/\b(?:evaluate|addInitScript)\s*\(/g)) {
    if (!code(x.index)) continue;
    const [a, b] = argsSpan(bare, x.index + x[0].length - 1);
    const inStrings = [...s.slice(a, b)].map((ch, k) => (bare[a + k] === ch ? ' ' : ch)).join('');
    // 渡す文字列の中に location か goto( か open( を持つ呼び出しを、字で画面を動かす呼び出しとして見つけるため
    if (/location|goto\s*\(|open\s*\(/.test(inStrings)) bad(x.index, lineText(x.index));
  }
  // open、goto、location を受ける分割代入を見つけるため
  for (const x of s.matchAll(/\{([^{}]*)\}\s*=(?![=>])\s*(?:await\s+)?([A-Za-z_$][\w$.]*)/g)) {
    // 文字列の外で open か goto か location の名前を持たない組を飛ばし、分割代入でない組を見ないため
    if (!code(x.index) || !/(?<![.\w$])(?:open|goto|location)(?![\w$])/.test(bare.slice(x.index, x.index + x[0].length))) continue;
    if (isScreen(x[2].split('.').map((n) => n.trim()), names)) bad(x.index, lineText(x.index));
  }
  const seen = new Set();
  // 2 つの書き方に当たった同じ位置の呼び出しを除き、違反の行をファイルの上から順に 1 回ずつ出すため
  return out.sort((a, b) => a.at - b.at).filter((c) => (seen.has(`${c.at}`) ? false : seen.add(`${c.at}`)));
}

// ファイルが読む部品のパスを集める。型だけの import と export(import type、export type)は集めない。
// 戻り値: { at, line, spec } の配列。spec は、文字列のリテラルでないときと、createRequire の呼び出しのときは null。
export function findImports(text) {
  const s = blankCode(text);
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const out = [];
  // import と export の from、副作用だけの import、import( と require(、createRequire( の、読む部品のすべての書き方を拾うため
  const re = /\b(?:import|export)\b[^;'"`]*?\bfrom\s*(['"])([^'"\n]*)\1|\bimport\s*(['"])([^'"\n]*)\3|\b(?:import|require)\s*\(\s*(?:(['"])([^'"\n]*)\5\s*,?\s*\)|(?!['"]))|\bcreateRequire\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    // 型だけの import と export は部品のコードを動かさないので、飛ばすため
    if (/^(?:import|export)\s+type\b/.test(m[0])) continue;
    out.push({ at: m.index, line: lineOf(m.index), spec: m[0].startsWith('createRequire') ? null : m[2] ?? m[4] ?? m[6] ?? null });
  }
  return out;
}

// URL の origin(小文字)を返す。origin を持たないときは空の字。
// 開く URL の origin を、型の origin と比べるため
export const originOf = (u) => u.trim().match(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i)?.[0]?.toLowerCase() ?? '';

// URL の origin を外し、# と ? で分け、クエリの「キー=値」をキーの順に並べた字にする。
export function normalizeUrl(u) {
  const bare = u.trim().slice(originOf(u).length) || '/';
  const [base, ...hash] = bare.split('#');
  const [p, ...q] = base.split('?');
  const key = (x) => x.split('=')[0];
  // 並びの順だけが違うクエリを同じと見るため
  const query = q.join('?').split('&').filter(Boolean).sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0)).join('&');
  return p + (query ? `?${query}` : '') + (hash.length > 0 ? `#${hash.join('#')}` : '');
}

// 型(値の入る区切りを :<名前> で書いた URL)に、開く URL(${…} を \u0000 にした字)が当たるかを見る。
// クエリも比べる。開く URL が origin を持つときは、型の origin と同じでなければ当たらない。
export function urlMatches(pattern, url) {
  if (originOf(url) && originOf(url) !== originOf(pattern)) return false;
  // URL の文字をそのまま照らすため
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 型の :<名前> を、/ ? # & = を含まない 1 つ以上の文字に当て、値の入るパスの区切りとクエリの値を当てるため
  const re = normalizeUrl(pattern).split(/(:[A-Za-z_][A-Za-z0-9_]*)/).map((x, i) => (i % 2 ? '[^/?#&=]+' : esc(x))).join('');
  // クエリまで同じ URL だけを合格にするため
  return new RegExp(`^${re}$`, 'u').test(normalizeUrl(url));
}

// 前提条件の「だれ:」の語を、括弧(半角と全角)と鉤括弧の外の「、」で分け、空の語と「ログインしていない」を除いた呼び名の配列を返す。
// 括弧の中の「、」は、1 つの呼び名の説明の中の読点なので、呼び名を分けない。
export function whoNames(pre) {
  const out = [''];
  let depth = 0;
  // 「だれ:」の語だけを 1 字ずつ見て、括弧の中かを見分けるため
  for (const c of pre.match(/だれ: ([^。]+)。/)?.[1] ?? '') {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '、' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'ログインしていない');
}

// 行が欄 notCreated(作らない理由)を持ち、key(呼び名か条件)が仮-番号を持つか。テストケースが利用者かデータを決めていない行は、作らずに残してよい。
export const unmade = (key, r) => typeof r?.notCreated === 'string' && r.notCreated.trim() !== '' && /仮-\d+/.test(key ?? '');

export const DONE = 'できている';

// 追加の仕方の文の頭の語の 4 つ。ADD_METHODS[2] を「テストの中で作る」として使う。
export const ADD_METHODS = ['e2e の seed で追加する', 'サービスが起動のときに', 'テストの中で作る', '追加できない: '];

// 秘密は secrets/ の 2 つのファイル(users.env は使う人が置く既にある利用者、generated.env はスクリプトが書く追加した利用者)だけに置き、スクリプトだけが読む。
// どちらも、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行を持つ。<名前> は英大文字と数字と _、_ROLE はテストケースの「だれ:」の呼び名。
export const SECRET_FILES = [e2ePath('.', 'secrets/users.env'), e2ePath('.', 'secrets/generated.env')];

// 変数の名前から利用者の <名前> と欄を取り出し、形の違う変数を見つけるため
export const USER_VAR = /^E2E_USER_([A-Z0-9_]+)_(ID|ROLE|PASSWORD)$/;

// 2 つのファイルを node:util の parseEnv で読む。ないファイルは、利用者のいないファイルとする。読めないとき(EPERM ほか)は、ファイルと理由の符号を持つ誤りを投げる
// (呼ぶ側が終了コード 2 にし、ユーザーに実行を頼むため)。値は返すだけで、出さない。
// 戻り値: { files: [{ file, exists, pairs }](pairs は [変数の名前, 値] の配列)、users: [{ key, name, role, id, password, file }] }。
// users は users.env が先、ファイルの中は <名前> の順。name は <名前> を英小文字にし、_ を - にした利用者の名前(ログインの状態の名前)。
export function readSecrets() {
  const files = [];
  const users = [];
  for (const file of SECRET_FILES) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { files.push({ file, exists: false, pairs: [] }); continue; }
      throw new Error(`${file} を読めない(${e.code})`);
    }
    const pairs = Object.entries(parseEnv(text));
    files.push({ file, exists: true, pairs });
    const get = (key, k) => pairs.find(([n]) => n === `E2E_USER_${key}_${k}`)?.[1] ?? '';
    // 利用者を、ファイルの中の <名前> の順に 1 人ずつ数えるため
    const keys = [...new Set(pairs.map(([n]) => n.match(USER_VAR)?.[1]).filter(Boolean))].sort();
    // ログインの状態の名前と、呼び名で利用者を引く lib/users.mjs と同じ名前にするため
    for (const key of keys) users.push({ key, name: key.toLowerCase().replaceAll('_', '-'), role: get(key, 'ROLE'), id: get(key, 'ID'), password: get(key, 'PASSWORD'), file });
  }
  return { files, users };
}

// 利用者 u の ID と _ROLE の字。
export const ownOf = (u) => [u.id, u.role].filter((v) => typeof v === 'string' && v !== '');

// 字 text が秘密の値 v を含むかを返す。v を含む同じ利用者の ID と _ROLE の字(own)を text から除いてから探す(setting-up-e2e-test-data の確かめ secrets の hasSecret と同じ)。
// パスワード keeper と同じ利用者の役割 shop_keeper のような、利用者自身の ID と役割の字の中の一致を違反にせず、ほかの所に出た値は見つけるため
export const hasSecret = (text, v, own) => own.filter((o) => o !== v && o.includes(v)).reduce((t, o) => t.split(o).join(''), text).includes(v);

// 探す秘密の値(利用者の _ID と _PASSWORD の 6 字以上の値)を、[値, 同じ利用者の ID と _ROLE の字] の配列で返す(setting-up-e2e-test-data の確かめ secrets と同じ)。
// ID が利用者の名前と同じ字のとき(追加した利用者の ID は名前と同じ字になる)は、名前は出してよい字なので、その ID は探さない。
export const secretEntries = (s) => s.users.flatMap((u) => [u.id === u.name ? '' : u.id, u.password].filter((v) => typeof v === 'string' && v.length >= 6).map((v) => [v, ownOf(u)]));

// 2 つのファイルの形の違反を、ファイルと <名前> と変数の名前だけで返す(値は出さない)。
// 変数は E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれかの形で、利用者ごとに 3 行が空でない値を持ち、同じ <名前> は 1 つのファイルだけにあり、パスワードは 6 字以上。
// generated.env の利用者は、<名前> が E2E_ で始まり、ID が e2e- で始まる。
export function secretProblems(s) {
  const out = [];
  // secrets/ のファイルが、利用者ごとの 3 行の形だけを持つようにするため
  for (const { file, pairs } of s.files) for (const [n] of pairs) if (!USER_VAR.test(n)) out.push(`${file}: 変数 ${n} が、E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれの形でもない`);
  const where = new Map();
  for (const u of s.users) {
    if (where.has(u.key) && where.get(u.key) !== u.file) out.push(`利用者 ${u.key}: ${where.get(u.key)} と ${u.file} の両方にある(1 つのファイルだけに置く)`);
    where.set(u.key, u.file);
    for (const k of ['ID', 'ROLE', 'PASSWORD']) if (!u[k.toLowerCase()]) out.push(`${u.file}: 利用者 ${u.key} の E2E_USER_${u.key}_${k} がないか、値が空(利用者ごとに _ID、_ROLE、_PASSWORD の 3 行を置く)`);
    if (u.password && u.password.length < 6) out.push(`${u.file}: 利用者 ${u.key} のパスワードが 6 字より短い(e2e は 6 字より短いパスワードを止める)`);
    if (u.file === SECRET_FILES[1] && (!u.key.startsWith('E2E_') || (u.id && !u.id.startsWith('e2e-')))) out.push(`${u.file}: 追加した利用者 ${u.key} の <名前> が E2E_ で始まらないか、ID が e2e- で始まらない`);
  }
  return out;
}

// 呼び名ごとに、当たる利用者を引く役割の一覧を、test-cases.mjs の rolesForName で返す。引く順は、(1) 役割の名前が呼び名と一字も違わない利用者、
// (2) 利用者の呼び名.json(info/)の対応で引いた役割の利用者、(3)「A か B」の呼び名を分けた役割(分けた役割も (1)(2) の順)。
// 戻り値: [{ role, users }] の配列(users は _ROLE が role と同じ利用者。いないときは空)。
export const ROLE_MAP = loadRoleMap('.');

export function rolesOf(name, users) { return rolesForName(name, users, ROLE_MAP.map).roles; }

// 引数: file は counts.json、report は試しを全件実行したときの report.json、infoFile は準備情報.json(どれも e2e のフォルダからのパス)。
// startedAt が report.json の実行(run.startedAt から report.json を書いた時刻まで)の中の時刻で、tables(DB のカタログから取った表の一覧)が 1 つ以上あり、
// before と after の表の集まりが tables と同じで、件数が 0 以上の整数で、表ごとに同じ。準備情報の データ.counting.dbFile がファイルを指すときは、
// そのファイルの表の一覧を node:sqlite で読み、tables と比べる。dbFile が「なし」のとき(サーバーの DB、コンテナの DB、起動済みの環境)は、
// lib/data.ts の listColumns で、データ.db.kind と データ.db.command の DB から表の一覧を取り直し、tables と比べる。データ.counting.listQuery の文が、counts.json の listQuery と同じで、lib/ の
// コードの中にあり、tables の表の名前を引用符で囲んで持たない。データ.cleanupRows(消す行がないときは空の配列)の行の表(name)が
// tables にあり、counts.json の removed(removeLoginRows の戻り値。表ごとの消した行の数)の表が、cleanupRows の表で、数が 0 以上の整数である。counts.json がないときも違反にする。
// 戻り値: 違反の行の配列。
// DB がファイルでないときに、lib/data.ts の listColumns で、表の一覧を DB から取り直す。戻り値は { names }(表の名前の配列)、{ error }(取り直せない理由)、{ skip }(取り直さない理由)のどれか。
export async function listTablesFromDb(info) {
  const db = info?.categories?.データ?.db ?? {};
  const kind = db.kind?.value;
  const command = String(db.command?.value ?? '').trim();
  // DB の種類ごとの、listColumns に渡す db の形(write-db-crud.mjs が書く Db の型)に合わせるため
  const FIELD = { postgres: 'psql', mysql: 'mysql', sqlserver: 'sqlcmd' };
  if (kind === 'project') return { skip: 'データ.db.kind が project(プロジェクトが lib/data.ts を書く DB)で、接続の形が決まらない' };
  let conn;
  if (kind === 'sqlite') conn = { kind, file: command };
  else if (FIELD[kind]) {
    let argv = null;
    try { argv = JSON.parse(command); } catch { /* 配列でないときは、下で理由を返す */ }
    if (!Array.isArray(argv) || argv.length === 0 || !argv.every((x) => typeof x === 'string')) return { error: `データ.db.command が、コマンドと引数の JSON の配列(${kind} のクライアント)でない` };
    conn = { kind, [FIELD[kind]]: argv };
  } else return { error: `データ.db.kind「${kind}」が、sqlite、postgres、mysql、sqlserver、project のどれでもない` };
  const dataTs = e2ePath('.', 'lib/data.ts');
  if (!fs.existsSync(dataTs)) return { error: `${dataTs} がない` };
  try {
    const mod = await import(pathToFileURL(path.resolve(dataTs)).href);
    if (typeof mod.listColumns !== 'function') return { error: `${dataTs} が、listColumns を export しない` };
    return { names: Object.keys(mod.listColumns(conn)) };
  } catch (e) { return { error: `DB の表の一覧を取り直せない(${String(e.message ?? e).split('\n')[0].slice(0, 200)})` }; }
}

export const usage = (m, fix = '記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す') => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };

// フォルダの下のファイルを集める。skip が null のときは、どのフォルダも飛ばさない。
export function walk(roots, skip = SKIP) {
  const out = [];
  const go = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) { if (!skip || !skip.test(p)) for (const n of fs.readdirSync(p)) go(path.join(p, n)); }
    // 大きな結果のファイルを読まないように、10 MB より小さいファイルだけを集めるため
    else if (st.size < 10_000_000) out.push(p);
  };
  roots.forEach(go);
  return out;
}

// 値を囲む ` を外した字と、中身が「<…>」の山かっこのまま(雛形の字のまま)かを見る関数。
// 雛形の山かっこは、値の全体が「<…>」で、引用符の外の中身が日本語の字(ひらがな、かたかな、漢字。語「か」を含む)を持つものとする。
// HTML のタグ(<html lang="ja">)と型(<T>)のような、引用符の外に日本語の字を持たないコードの字と、閉じるタグ「</」を持つ HTML の要素(<button>ログイン</button>)は、雛形の山かっこと見ない。
// 値を囲む ` は、読む人のための飾りで、値の字ではないので外す
export const bare = (v) => String(v ?? '').trim().replace(/^`(.*)`$/u, '$1').trim();

// ひらがな、かたかな、漢字を、雛形の山かっこの中身の日本語の字として見分けるため
export const JA_CHAR = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

// 値の全体が「<…>」で閉じるタグを持たず、引用符の外に日本語の字を持つものだけを雛形の山かっこと見なすため
export const placeholder = (v) => { const b = bare(v); return /^<.*>$/su.test(b) && !b.includes('</') && JA_CHAR.test(b.slice(1, -1).replace(/"[^"]*"|'[^']*'/gu, '')); };

// アカウント.usersFile の値と、アカウント.addMethod の値の頭(形のファイル references/準備情報.schema.json の usersFile と addMethod と同じ)。
export const USERS_FILE = 'e2e/secrets/users.env';

// lib/users.mjs が書き出す部品。
export const USER_PARTS = ['users', 'userFor', 'credentialsFromSecrets', 'addUser', 'removeUsers'];

// アカウント.addMethod の頭のうち、追加した利用者をテストの中で作る追加の仕方。その利用者は、ログインの setup と verified の対象にしない。
export const IN_TEST = 'テストの中で作る';

// ファイルのコード(注記を除いた字)が、名前を書き出す(export の const、let、function、async function か、export { … } の中の名前)かを見る。
export const exports = (code, name) => new RegExp(`\\bexport\\s+(?:const|let|var|(?:async\\s+)?function\\*?)\\s+${name}\\b|\\bexport\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`).test(code);

// lib/準備の確かめ.e2e.ts の群「[準備] テスト用の DB の操作」が持つ、題名の決まった 5 つのテスト。
export const CRUD_GROUP = '[準備] テスト用の DB の操作';

export const CRUD_TESTS = ['作成: 極端な値の行を追加して読める', '読み取り: 行を読み、数え、表と列の一覧を調べられる', '更新: 行の値を変えて読める', '削除: 目印を持つ行だけを消し、件数が前と同じに戻る', '誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける'];

// lib/準備の確かめ.e2e.ts の、画面のパスを確かめる群。
export const PATHS_GROUP = '[準備] 画面のパス';

// 画面の部品.components の欄 name が持つ行の種類。
export const PART_KINDS = ['マウスを重ねると出る操作', '確認のダイアログ', '遅れて出る表示', '表示し終わったことの見分け方', '一覧を絞り込む操作'];

// ── 件数の確かめ。automating-e2e-test-execution の準備の検査 5 と、2 つの準備のスキルの確かめ counts が使う。read と notes は呼び出し元が渡す。──
export async function checkCounts(file, report, infoFile, { read, notes }) {
  const out = [];
  const fail = (m) => out.push(m);
  let info;
  try { info = JSON.parse(read(infoFile)); } catch { fail(`${infoFile}: JSON でない`); return out; }
  const d = info?.categories?.データ ?? {};
  const val = (k) => { const v = d.counting?.[k]?.value; return typeof v === 'string' ? v.trim() : undefined; };
  const query = val('listQuery');
  const dbFile = val('dbFile');
  const removes = Array.isArray(d.cleanupRows) ? d.cleanupRows : null;
  for (const [label, ok] of [['データ.counting.listQuery', query], ['データ.counting.dbFile', dbFile], ['データ.cleanupRows', removes]]) if (!ok) fail(`${infoFile}: ${label} がない`);
  const run = JSON.parse(read(report)).run ?? {};
  let j;
  try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { fail(`${file}: 読めないか、JSON でない`); return out; }
  const from = Date.parse(run.startedAt ?? '');
  const to = fs.statSync(report).mtimeMs;
  const at = Date.parse(j.startedAt ?? '');
  if (Number.isNaN(at) || Number.isNaN(from) || at < from || at > to) fail(`${file}: startedAt「${j.startedAt}」が、${report} の実行(${run.startedAt} から report.json を書いた時刻まで)の中の時刻でない`);
  const tb = Array.isArray(j.tables) ? j.tables : [];
  const b = j.before ?? {};
  const a = j.after ?? {};
  if (tb.length === 0) fail(`${file}: tables に表がない`);
  for (const k of tb) {
    for (const [name, x] of [['before', b], ['after', a]]) {
      if (!(k in x)) fail(`${k}: 表の一覧にあり、${name} にない`);
      else if (!Number.isInteger(x[k]) || x[k] < 0) fail(`${k}: ${name} の件数「${x[k]}」が 0 以上の整数でない`);
    }
  }
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (!tb.includes(k)) fail(`${k}: before か after にあり、表の一覧にない`);
    else if (k in b && k in a && b[k] !== a[k]) fail(`${k}: 前 ${b[k]}、後 ${a[k]}`);
  }
  if (query) {
    if (j.listQuery !== query) fail(`${file}: listQuery「${j.listQuery ?? ''}」が、準備情報の データ.counting.listQuery と違う(サービスが listTables の問い合わせの文を書く)`);
    for (const k of tb) if (query.includes(`'${k}'`) || query.includes(`"${k}"`)) fail(`${k}: 準備情報の データ.counting.listQuery が、表の名前を書き並べている(DB のカタログに問い合わせる)`);
    // listTables がその文で問い合わせるかを、lib/ のコードのファイルの中身で見るため
    const code = walk([e2ePath('.', 'lib/').replace(/\/$/, '')]).filter((f) => CODE_EXT.test(f)).map((f) => read(f));
    if (!code.some((x) => x.includes(query))) fail(`準備情報の データ.counting.listQuery が、lib/ のコードの中にない(listTables が、この文で問い合わせる)`);
  }
  if (dbFile && dbFile !== 'なし') {
    if (!fs.existsSync(dbFile)) fail(`${dbFile}: 準備情報の データ.counting.dbFile のファイルがない(サービスは、止めるときに表の写し work/logs/counts-db.sqlite を残す)`);
    else {
      let names = null;
      try {
        const { DatabaseSync } = await import('node:sqlite');
        const db = new DatabaseSync(dbFile, { readOnly: true });
        names = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
        db.close();
      } catch (e) { fail(`${dbFile}: 表の一覧を読めない(${e.message})`); }
      if (names) {
        for (const n of names) if (!tb.includes(n)) fail(`${n}: DB のファイルにあり、${file} の tables にない`);
        for (const n of tb) if (!names.includes(n)) fail(`${n}: ${file} の tables にあり、DB のファイルにない`);
      }
    }
  }
  else if (dbFile === 'なし') {
    const got = await listTablesFromDb(info);
    if (got.names) {
      for (const n of got.names) if (!tb.includes(n)) fail(`${n}: DB から取り直した表の一覧にあり、${file} の tables にない`);
      for (const n of tb) if (!got.names.includes(n)) fail(`${n}: ${file} の tables にあり、DB から取り直した表の一覧にない`);
    } else if (got.skip) notes.push(`表の一覧を取り直さなかった: ${got.skip}`);
    // 実行のたびに立てて止める環境は、止めたあとの DB に入れないので、取り直せないことを違反にしない
    else if (d?.db && info?.categories?.環境?.shape?.shape?.value === '実行のたびに立てて止める') notes.push(`表の一覧を取り直さなかった: ${got.error}(実行のたびに立てて止める環境は、実行のあとに DB がない)`);
    else fail(`${got.error}(データ.counting.dbFile が「なし」のときは、DB から表の一覧を取り直して tables と比べる)`);
  }
  if (removes) {
    const condTables = removes.map((r) => String(r?.name ?? ''));
    for (const t of condTables) if (!tb.includes(t)) fail(`${t}: 準備情報の データ.cleanupRows の表が、${file} の tables にない`);
    const rm = j.removed;
    if (!rm || typeof rm !== 'object' || Array.isArray(rm)) fail(`${file}: removed(removeLoginRows が表ごとに消した行の数)がない`);
    else for (const [k, v] of Object.entries(rm)) {
      if (!condTables.includes(k)) fail(`${k}: ${file} の removed にあり、準備情報の データ.cleanupRows にない`);
      else if (!Number.isInteger(v) || v < 0) fail(`${k}: removed の数「${v}」が 0 以上の整数でない`);
    }
  }
  return out;
}
// ── 件数の確かめ、ここまで ──

// 前提条件の「データ:」のあとの字を、括弧(半角と全角)と鉤括弧の外の「。」で文に分け、末尾の「。」を除いた文の配列を返す(「なし」と空の文を除く)。
// setting-up-e2e-test-data の、要る利用者とデータの一覧を決める step が「データ:」を文ごとに分け、準備情報の データ.requiredData が文ごとに 1 行を持つのと同じ分け方。
export function dataSentences(pre) {
  const out = [''];
  let depth = 0;
  // 前提条件の「データ:」のあとの字だけを文に分けるため
  for (const c of pre.match(/データ: (.+)$/u)?.[1] ?? '') {
    // 括弧と鉤括弧の中の「。」で文を分けないように、深さを数えるため
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '。' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'なし');
}

// テストケースの表 t(前提条件の列を持つ { cols, rows })から、呼び名ごとの ID(who)と、「データ:」の文(dataSentences で分けた文)ごとの ID(data)を集める。
// 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形に合わない行と、「データ:」が別の行の ID か「前の行」を指す行は、行ごとに読めないので、提案に回す行として ID を loose に入れる。
// setting-up-e2e-test-data の確かめ needs と、automating-e2e-test-execution の準備の検査 8(アカウント)が、同じ行を提案に回すように、この 1 つを使う。col は呼び出し元が渡す(列がないときに違反を出す)。
export function needsFrom(t, col) {
  const ic = col(t, 'ID');
  const pc = col(t, '前提条件');
  const who = new Map();
  const data = new Map();
  const loose = [];
  const add = (m, k, id) => m.set(k, [...new Set([...(m.get(k) ?? []), id])]);
  if (ic < 0 || pc < 0) return { who, data, loose, formed: 0 };
  let formed = 0;
  for (const r of t.rows) {
    const pre = r[pc] ?? '';
    // 前提条件が決まった形の行だけから呼び名とデータの文を集め、別の行の ID か「前の行」を指す行を提案に回すため
    if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre) || /([A-Za-z]+-[0-9]+|前の行)/u.test(pre.replace(/(?:画面|だれ): [^。]+。/gu, ''))) { loose.push(r[ic]); continue; }
    formed++;
    for (const n of whoNames(pre)) add(who, n, r[ic]);
    for (const d of dataSentences(pre)) add(data, d, r[ic]);
  }
  return { who, data, loose, formed };
}

// ── 値と画面の URL を決めていない行の確かめ。setting-up-e2e-test-harness と setting-up-e2e-test-data の check-e2e-setup.mjs と automating-e2e-test-execution の check-preparation-gates.mjs に、ここから undecidedRows までを同じ形で写す。──
// 引数: a はテストケースの JSON の最初の表、b は突き合わせの最初の表、p は表「テストケースの修正の提案」か undefined(どれも { cols, rows })。列があることは、呼ぶ側が確かめる。
// 値を決めていない行: 列「準備」「手順」「期待結果」と、前提条件の「画面:」のほかに仮-番号を持つ行。画面の URL を決めていない行: startOf の kind が
// undecided の行(仮-番号の画面と、括弧のない画面と、URL を持たない「なし(外部: …)」)。どちらも種類に「値を決めていない」を持ち、
// 値を決めていない行(種類に「値を決めていない」を持ち、画面の URL を決めていない行でない行を含む)は根拠が「テストケースが値を決めていない」で、
// 画面の URL を決めていない行は根拠が「テストケースが画面の URL を決めていない」で始まる、同じ ID の提案の行を持つ。
// 戻り値: 違反の行の配列。
export function undecidedRows(a, b, p) {
  const at = (t, n) => (t ? t.cols.indexOf(n) : -1);
  const [ic, pc, kc, bid, pid, pr] = [at(a, 'ID'), at(a, '前提条件'), at(b, '種類'), at(b, 'ID'), at(p, 'ID'), at(p, '根拠')];
  const cells = ['準備', '手順', '期待結果'].map((n) => [n, at(a, n)]);
  const has = (id, word) => pid >= 0 && pr >= 0 && p.rows.some((x) => x[pid] === id && (x[pr] ?? '').startsWith(word));
  const out = [];
  for (const r of a.rows) {
    const row = b.rows.find((x) => x[bid] === r[ic]);
    if (!row) continue;
    const pre = r[pc] ?? '';
    const onScreen = startOfShared(pre, r[at(a, '手順')] ?? '', r[at(a, '準備')] ?? '').kind === 'undecided';
    // テストケースが値を決めていない欄を見つけるため
    const temp = cells.filter(([, c]) => /仮-\d+/.test(r[c] ?? '')).map(([n]) => n);
    // 「画面:」の字を除いた前提条件の仮-番号を見て、「データ:」の値を決めていない行も見つけるため
    if (/仮-\d+/.test(pre.replace(/画面: [^。]+。/, ''))) temp.push('前提条件');
    const kind = (row[kc] ?? '').split('、').includes('値を決めていない');
    const where = [...temp, ...(onScreen ? ['前提条件の「画面:」'] : [])];
    if (where.length > 0 && !kind) out.push(`${r[ic]}: 列「${where.join('」「')}」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない`);
    if ((temp.length > 0 || (kind && !onScreen)) && !has(r[ic], 'テストケースが値を決めていない')) out.push(`${r[ic]}: テストケースが値を決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが値を決めていない」で始まるこの ID の行がない`);
    if (onScreen && !has(r[ic], 'テストケースが画面の URL を決めていない')) out.push(`${r[ic]}: 前提条件の「画面:」の URL をテストケースが決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが画面の URL を決めていない」で始まるこの ID の行がない`);
  }
  return out;
}
