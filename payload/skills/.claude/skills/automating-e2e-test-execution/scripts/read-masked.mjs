#!/usr/bin/env node
// パスワードを持ちうるファイル(テストケースの md、テストベース、アプリのリポジトリのファイル、準備のファイル、テストのファイル、e2e の実行の結果)を、
// パスワードの字を伏せて、行の番号付きで出す。AI がパスワードの字を読まずにファイルを読むために使う。setting-up-e2e-testing と automating-e2e-test-execution が同じ中身を持つ。
// 使い方: node read-masked.mjs [--password-file <絶対のパス>] [--lines <開始>-<終わり>] [--grep <正規表現>] <ファイル>...
// 出力: ファイルごとに見出し「==> <ファイル> <==」と、cat -n と同じ形の行(6 桁に右寄せした行の番号、タブ、伏せたあとの行)を出し、
//   最後に、ファイルごとに「伏せた行: <ファイル>: <行>(値 <番号>)、…」か「伏せた行: <ファイル>: なし」を出す。
// 伏せた字は、<パスワードの字> に置き換える。値の番号は、1 回の呼び出しで渡したすべてのファイルを通して、同じ値に同じ番号を付ける(比べたいファイルは 1 回でまとめて渡す)。
// --lines は出す行の範囲を、--grep は伏せたあとの行が当たる行だけを出す(伏せる判断と、伏せた行の一覧は、ファイルの全体で決める)。
// --password-file は、パスワードのファイル(.env の形)の 4 字以上の値を、どの行でも伏せる(値が空か「ない」のときは読まない)。
// 終了コード: 0 は全部のファイルを出した、1 は読めないファイルがあった、
//   2 は呼び出しの誤りか、名前が .env で始まる見本でないファイルを渡したときか、パスワードのファイルを読めないとき(どのファイルも読まない)。
// ほかのスクリプトは、関数 maskText(1 行を伏せる)と maskLines(全文を行ごとに伏せる)と定数 MASK を読み込んで使う。
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';

export const MASK = '<パスワードの字>';
const WORD = '(?:パスワード|暗証番号|[A-Za-z_]*(?:password|passwd|pwd)[A-Za-z0-9_]*|(?<![A-Za-z])pw(?![A-Za-z]))';
const KEY = new RegExp(WORD, 'gi');
const HAS_KEY = new RegExp(WORD, 'i');
const JA = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|rb|go|java|kt|php|cs|rs|vue|svelte|swift|scala)$/i;
const LIT = /「([^」]*)」|『([^』]*)』|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`]*)`/g;
const ENV_LINE = /^(\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*(?:PASSWORD|PASSWD|PWD|SECRET|TOKEN|_KEY|JWT)[A-Za-z0-9_]*\s*=\s*)(.*?)\s*$/i;
const ENV_ANY = /(?<![A-Za-z0-9_])[A-Z][A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|_KEY|JWT)[ \t]*=[ \t]*/g;
const URL_CRED = /[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:([^@\s/]+)@/gi;
const CALL_FILL = /\b(?:fill|type|pressSequentially)\s*\(/g;
const CALL_HASH = /[A-Za-z_.]*(?:crypt|hash|password|passwd)[A-Za-z0-9_]*\s*\(/gi;
// 値として伏せてよい字か。空、日本語を持つ字、置き場の字(<…>、{…}、${…})と、URL の道は伏せない。
const valueLike = (v) => v.trim() !== '' && !JA.test(v) && !/^\s*[<{$]/.test(v) && !/^\s*(\/|https?:)/.test(v);
// 語を - か _ で区切った 1 つの語として持ち、数字を持たない名前(password、login-password、user_pwd)。属性と id の値として伏せない。
const keyName = (v) => /(^|[-_])(password|passwd|pwd|pw)([-_]|$)/i.test(v) && !/\d/.test(v);
// 型と属性の語(string、required)。語だけのセルの右のセルと、最初の引用符の形では、値でないので伏せない。
const PLAIN = /^(string|number|boolean|null|undefined|true|false|required|optional|text|password|hidden|none)$/i;
// 語を持つラベルとセレクタ(語だけの字、空白を持つ字、#、.、[、= を持つ字)。最初の引用符の形では、値でなくラベルとして伏せない。
const labelLike = (v) => HAS_KEY.test(v) && (/\s/.test(v) || /^[#.[]/.test(v) || /[=[\]]/.test(v) || new RegExp(`^\\W*${WORD}\\W*$`, 'i').test(v));
// 文字列のあとに「と出る」「が出る」「と表示」「が表示」が続くか(画面に出る文言で、入れる値でない)。
const shown = (line, lit) => /^[ \t]*(?:と|が)[ \t]*(?:出|表示)/.test(line.slice(lit.e));

// 1 行の中の文字列の字の位置(中身の始まりと終わり)の一覧を返す。
function literals(line) {
  return [...line.matchAll(LIT)].map((m) => ({ s: m.index, e: m.index + m[0].length, is: m.index + 1, ie: m.index + m[0].length - 1 }));
}

// 開きかっこの位置から、閉じかっこまでの、深さ 1 の文字列と、深さ 1 の最初の , の位置を返す。
function argsOf(line, open, lits) {
  let depth = 0;
  let comma = -1;
  const inside = [];
  for (let i = open; i < line.length; i += 1) {
    const lit = lits.find((l) => l.s === i);
    if (lit) { if (depth === 1) inside.push(lit); i = lit.e - 1; continue; }
    if (line[i] === '(') depth += 1;
    else if (line[i] === ')') { depth -= 1; if (depth === 0) break; }
    else if (line[i] === ',' && depth === 1 && comma < 0) comma = i;
  }
  return { inside, comma };
}

// 1 行の伏せる範囲を集める。spans は { s, e, v }(e は含まない)。known は、パスワードのファイルの 4 字以上の値。
function spansOf(line, { code = false, cells = [], known = [] } = {}) {
  const spans = [];
  const add = (s, e, force = false) => {
    const v = line.slice(s, e);
    if (v === MASK || (!force && !valueLike(v))) return;
    if (spans.some((x) => s < x.e && x.s < e)) return;
    spans.push({ s, e, v });
  };
  // パスワードのファイルの値は、語のない行(trace.md の入れた字)でも伏せる。
  for (const v of known) for (let at = line.indexOf(v); at >= 0; at = line.indexOf(v, at + v.length)) add(at, at + v.length, true);
  const lits = literals(line);
  if (!code) {
    const env = ENV_LINE.exec(line);
    if (env && env[2] !== '') {
      const s = env[1].length;
      const q = /^(["'])(.*)\1$/.exec(env[2]);
      if (q) add(s + 1, s + 1 + q[2].length); else add(s, s + env[2].length);
    }
    // md の ` の中のような、行の途中の .env の形(`E2E_USER_ADMIN_PASSWORD=…`)。
    for (const m of line.matchAll(ENV_ANY)) {
      const at = m.index + m[0].length;
      const lit = lits.find((l) => l.s === at);
      if (lit) add(lit.is, lit.ie);
      else { const w = /^[^\s`|]+/.exec(line.slice(at)); if (w) add(at, at + w[0].length); }
    }
  }
  for (const m of line.matchAll(URL_CRED)) { const s = m.index + m[0].length - 1 - m[1].length; add(s, s + m[1].length); }
  for (const c of cells) add(c.s, c.e);
  for (const m of line.matchAll(CALL_HASH)) {
    const { inside, comma } = argsOf(line, m.index + m[0].length - 1, lits);
    const first = inside[0];
    if (first && (comma < 0 || first.s < comma)) add(first.is, first.ie);
  }
  if (HAS_KEY.test(line)) {
    for (const m of line.matchAll(CALL_FILL)) {
      const { inside } = argsOf(line, m.index + m[0].length - 1, lits);
      const last = inside[inside.length - 1];
      if (last) add(last.is, last.ie);
    }
  }
  for (const m of line.matchAll(KEY)) {
    if (spans.some((x) => x.s <= m.index && m.index < x.e)) continue;
    const end = m.index + m[0].length;
    const own = lits.find((l) => l.is <= m.index && end <= l.ie);
    const after = own ? own.e : end;
    const sep = /^(["'`]?)([^:：=「」『』"'`|\n。]{0,15}?)\s*([:：=]|は|\bis\b)\s*/i.exec(line.slice(after));
    const soft = sep && (sep[3] === 'は' || /^is$/i.test(sep[3]));
    // 語が文字列の中にあるときと、コードのファイルでは、語と区切りの字の間に、ほかの字を置かない(className= のようなほかの名前の値を伏せないため)。
    if (sep && !(own && sep[1]) && !((own || code) && sep[2].trim() !== '')) {
      const vs = after + sep[0].length;
      const lit = lits.find((l) => l.s === vs);
      if (lit) { if (!shown(line, lit)) add(lit.is, lit.ie); continue; }
      if (!code) {
        const word = soft ? /^[!-~]{3,}/.exec(line.slice(vs).replace(/\|[\s\S]*$/, '')) : /^[^\s、。，,;|)）」』`]+/.exec(line.slice(vs));
        // 語を持つ値(type=password、id=login-password)と、「は」のあとの数字も記号も持たない英語の語と、関数の呼び出しの「(」を持つ字は、値でないので伏せない。
        if (word && !keyName(word[0]) && (!soft || (/[0-9!-/:-@[-`{-~]/.test(word[0]) && !word[0].includes('(')))) { add(vs, vs + word[0].length); continue; }
      }
      if (!soft) continue;
    }
    const next = lits.find((l) => l.s >= after && l.s - after <= 40 && !line.slice(after, l.s).includes('。'));
    // コードのファイルと ` の中では、語が文字列の中にあるとき(ラベル、セレクタ、属性の値、名前)は、ほかの文字列を値と見なさない。
    if (own && (code || line[own.s] === '`')) continue;
    // 空白を持つ字は、文言かラベルなので伏せない。画面に出る文言(「…」と出る)も伏せない。
    const nv = next ? line.slice(next.is, next.ie) : '';
    if (next && !labelLike(nv) && !/\s/.test(nv) && !PLAIN.test(nv) && !shown(line, next)) add(next.is, next.ie);
  }
  return spans.sort((a, b) => a.s - b.s);
}

// md の表の行を、セルの位置に分ける(\ で逃がした | と、` の中の | では分けない)。
function cellsOf(line) {
  if (!/^\s*\|.*\|\s*$/.test(line)) return null;
  const out = [];
  let start = line.indexOf('|') + 1;
  let tick = false;
  for (let i = start; i < line.length; i += 1) {
    if (line[i] === '`') tick = !tick;
    else if (line[i] === '|' && line[i - 1] !== '\\' && !tick) { out.push({ s: start, e: i }); start = i + 1; }
  }
  return out.map(({ s, e }) => {
    const raw = line.slice(s, e);
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    return { s: s + lead, e: s + lead + text.length, text };
  });
}

// 表の行ごとに、伏せるセルの位置を決める(列の名前が語を持つ列のセルと、語だけのセルの右のセル)。コードの囲みの中の行は、表として読まない。
function tableCells(lines, code) {
  const out = lines.map(() => []);
  if (code) return out;
  let header = null;
  let fence = false;
  const sepRow = (cells) => cells && cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.text));
  const bare = (t) => t.replace(/[*`]/g, '').trim();
  for (let i = 0; i < lines.length; i += 1) {
    if (/^\s*(?:```|~~~)/.test(lines[i])) { fence = !fence; header = null; continue; }
    const cells = fence ? null : cellsOf(lines[i]);
    if (!cells) { header = null; continue; }
    if (sepRow(cellsOf(lines[i + 1] ?? ''))) { header = cells.map((c) => HAS_KEY.test(c.text)); continue; }
    if (sepRow(cells)) continue;
    cells.forEach((c, k) => {
      if (header?.[k] && c.text !== '') out[i].push(c);
      const t = bare(c.text);
      const v = cells[k + 1] ? bare(cells[k + 1].text) : '';
      if (/^\S{0,6}(パスワード|暗証番号|password|passwd|pwd|pw)\S{0,6}$/i.test(t) && !/[:：=「」"']/.test(t) && v !== '' && !/\s/.test(v) && !PLAIN.test(v)) out[i].push(cells[k + 1]);
    });
  }
  return out;
}

const replace = (line, spans) => [...spans].reverse().reduce((t, sp) => t.slice(0, sp.s) + MASK + t.slice(sp.e), line);

// 1 行(か 1 つの文)を、表の決まりを使わずに伏せる。check-test-files.mjs と check-end-conditions.mjs が、期待結果の文と出力の行を伏せるために使う。
export function maskText(s, { code = false, known = [] } = {}) {
  const line = String(s);
  return replace(line, spansOf(line, { code, known }));
}

// 全文を行ごとに伏せる。返り値は、伏せたあとの行の配列と、伏せた行の番号(1 から)の配列と、行の番号ごとの伏せた値の配列。
export function maskLines(text, { code = false, known = [] } = {}) {
  const lines = String(text).split(/\r?\n/);
  // 末尾の改行のあとの空の行は、行に数えない。
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const cells = tableCells(lines, code);
  const out = [];
  const masked = [];
  const values = new Map();
  lines.forEach((line, i) => {
    const spans = spansOf(line, { code, cells: cells[i], known });
    out.push(replace(line, spans));
    if (spans.length > 0) { masked.push(i + 1); values.set(i + 1, [...new Set(spans.map((sp) => sp.v))]); }
  });
  return { lines: out, masked, values };
}

function main(args) {
  const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
  let range = null;
  let grep = null;
  let pwFile = '';
  const files = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--lines') {
      const m = /^(\d+)-(\d+)$/.exec(args[i + 1] ?? '');
      if (!m) stop('--lines は <開始>-<終わり> の形(例: --lines 1-300)');
      range = [Number(m[1]), Number(m[2])];
      i += 1;
    } else if (args[i] === '--grep') {
      if (!args[i + 1]) stop('--grep のあとに正規表現がない');
      try { grep = new RegExp(args[i + 1], 'i'); } catch { stop('--grep の正規表現が読めない'); }
      i += 1;
    } else if (args[i] === '--password-file') {
      if (i + 1 >= args.length) stop('--password-file のあとにパスがない');
      pwFile = args[i + 1].trim().replace(/^`(.*)`$/u, '$1').trim();
      i += 1;
    } else files.push(args[i]);
  }
  if (files.length === 0) stop('read-masked.mjs [--password-file <絶対のパス>] [--lines <開始>-<終わり>] [--grep <正規表現>] <ファイル>...');
  files.forEach((f, i) => { if (/^\.env/i.test(path.basename(f)) && !/(example|sample|template)/i.test(path.basename(f))) stop(`${i + 1} 番目のファイル: 名前が .env で始まり見本でないファイルは読まない`); });
  // パスワードのファイル(空か「ない」のときは読まない。囲む ` は外す)の 4 字以上の値を、長い順に集める。値は出さない。
  let known = [];
  if (pwFile && pwFile !== 'ない') {
    if (!path.isAbsolute(pwFile)) stop(`--password-file が絶対のパスでない: ${pwFile}`);
    let t;
    try { t = fs.readFileSync(pwFile, 'utf8'); } catch (e) { stop(`パスワードのファイルを読めない: ${pwFile}(${e.code ?? e.message})`); }
    known = [...new Set(Object.values(parseEnv(t)).filter((v) => v.length >= 4))].sort((a, b) => b.length - a.length);
  }
  const ids = new Map();
  const idOf = (v) => { if (!ids.has(v)) ids.set(v, ids.size + 1); return ids.get(v); };
  let unreadable = false;
  const summary = [];
  for (const file of files) {
    let buf;
    try { buf = fs.readFileSync(file); } catch (e) { console.log(`読めない: ${file}(${e.code ?? e.message})`); unreadable = true; continue; }
    console.log(`==> ${file} <==`);
    if (buf.includes(0)) { console.log('読まない(バイナリのファイル)'); summary.push(`伏せた行: ${file}: なし`); continue; }
    const { lines, masked, values } = maskLines(buf.toString('utf8'), { code: CODE.test(file), known });
    lines.forEach((text, i) => {
      const n = i + 1;
      if (range && (n < range[0] || n > range[1])) return;
      if (grep && !grep.test(text)) return;
      console.log(`${String(n).padStart(6)}\t${text}`);
    });
    const marks = masked.map((n) => `${n}(${values.get(n).map((v) => `値 ${idOf(v)}`).join('、')})`);
    summary.push(`伏せた行: ${file}: ${marks.length > 0 ? marks.join('、') : 'なし'}`);
  }
  for (const s of summary) console.log(s);
  process.exit(unreadable ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main(process.argv.slice(2));
