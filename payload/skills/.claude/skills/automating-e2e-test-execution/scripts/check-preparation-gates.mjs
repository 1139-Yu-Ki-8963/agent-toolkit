#!/usr/bin/env node
// 準備の検査 11 個を実行して、テストの準備を確かめる(step 2-4)。カレントのフォルダは <e2e のフォルダ>。
// 使い方: node check-preparation-gates.mjs <工程>
// 準備の検査ごとに、違反の行と「準備の検査 <名前>: 終了コード <値>」の行を出す。秘密の値と npm の出力は出さない。
// 準備の検査 5 と 8 は、アカウント.accounts の use が「使わない」で始まる行の e2e の名前を、アカウント.usages で指す行の caseIds の ID の群と状態を求めない。
// 準備の検査のあとに、その ID ごとに「使わないアカウントの行: <ID>: <e2e の名前>(<use の値>)」の行を出す(終了コードは変えない)。
// 終了コード: 0 はすべて合格、1 は不合格あり、2 は呼び出しの誤りか、読むファイルがない(counts.json がないときは 1)。
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';

const [stage] = process.argv.slice(2);
if (!stage) { console.log('呼び出しの誤り: check-preparation-gates.mjs <工程>'); process.exit(2); }
// 元のテストケースの md のパスは、setting-up-e2e-testing が e2e のフォルダに書いた場所のファイル(テストケースの場所-<工程>.txt)の 1 行目とする。元の md は読むだけで、書き換えない。
const PLACE = `テストケースの場所-${stage}.txt`;
const MD = fs.existsSync(PLACE) ? fs.readFileSync(PLACE, 'utf8').split('\n')[0].trim() : PLACE;
const PLAN = `テストデータの計画-${stage}.md`;
const MATCH = `突き合わせ-${stage}.md`;
const INFO = '準備情報.json';
const PROPOSAL = 'テストケースの修正の提案';
const COUNTS = 'results/try/counts.json';
const TRY_REPORT = 'results/try/report.json';
class Unreadable extends Error {}
let errors = [];
const fail = (m) => errors.push(m);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { throw new Unreadable(`読めない: ${p}(${e.code})`); } };
const readJson = (p) => { const s = read(p); try { return JSON.parse(s); } catch { throw new Unreadable(`JSON の形でない: ${p}`); } };
const list = (d) => { try { return fs.readdirSync(d); } catch (e) { throw new Unreadable(`読めない: ${d}(${e.code})`); } };
const SKIP = /(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$/;

// フォルダの下のファイルを集める。skip が null のときは、どのフォルダも飛ばさない。
function walk(roots, skip = SKIP) {
  const out = [];
  const go = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) { if (!skip || !skip.test(p)) for (const n of fs.readdirSync(p)) go(path.join(p, n)); }
    else if (st.size < 10_000_000) out.push(p);
  };
  roots.forEach(go);
  return out;
}

// md の表を、直前の見出しの文とともに取り出す。コードの囲みの中は読まない。
function tables(text) {
  const lines = text.split('\n');
  const out = [];
  let head = '';
  let fence = false;
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    const h = l.match(/^#{1,6}\s+(.*)$/);
    if (h) { head = h[1].trim(); continue; }
    if (l.trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const t = { head, cols: cells(l), rows: [] };
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { t.rows.push(cells(lines[i])); i++; }
      i--;
      out.push(t);
    }
  }
  return out;
}
// 見出し「-」は、ファイルの最初の表。
function table(file, heading) {
  const all = tables(read(file));
  const t = heading === '-' ? all[0] : all.find((x) => x.head === heading);
  if (!t) throw new Unreadable(`${file} に、見出し「${heading}」の下の表がない`);
  return t;
}
function col(t, name) {
  const c = t.cols.indexOf(name);
  if (c < 0) fail(`列「${name}」がない(見出し「${t.head || '(最初の表)'}」の表)`);
  return c;
}
const values = (t, name) => { const c = col(t, name); return c < 0 ? [] : t.rows.map((r) => r[c]); };
const results = (files) => files.flatMap((f) => (readJson(f).run?.results ?? []).filter((x) => x.selected));

// テストケースの md の前提条件から、呼び名ごとの ID と、「データ:」の文(dataSentences で分けた文。末尾の「。」を除く)ごとの ID を集める。
// 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行だけを使い、形に合わない行の ID は loose に入れる。
function needsOf() {
  const t = table(MD, '-');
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
    if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre)) { loose.push(r[ic]); continue; }
    formed++;
    for (const n of whoNames(pre)) add(who, n, r[ic]);
    for (const d of dataSentences(pre)) add(data, d, r[ic]);
  }
  return { who, data, loose, formed };
}

// 前提条件の「データ:」のあとの字を、括弧(半角と全角)と鉤括弧の外の「。」で文に分け、末尾の「。」を除いた文の配列を返す(「なし」と空の文を除く)。
// setting-up-e2e-testing の check-e2e-setup.mjs の dataSentences と同じ分け方(準備情報の データ.requiredData は、文ごとに 1 行を持つ)。
function dataSentences(pre) {
  const out = [''];
  let depth = 0;
  for (const c of pre.match(/データ: (.+)$/u)?.[1] ?? '') {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '。' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'なし');
}

// 表が 1 行以上を持ち(allowEmpty のときは 0 行でもよい)、基準の表の値が 1 行ずつあり、列の値が正規表現に合う。
function checkTable(t, label, keys, conds, allowEmpty = false) {
  if (t.rows.length === 0 && !allowEmpty) fail(`${label} の表が 0 行`);
  if (keys) {
    const [name, base, baseCol] = keys;
    const want = values(base, baseCol);
    const got = values(t, name);
    for (const v of want) { const n = got.filter((x) => x === v).length; if (n !== 1) fail(`${label}: ${v} の行が ${n} 行ある(1 行のはず)`); }
    for (const v of new Set(got)) if (!want.includes(v)) fail(`${label}: ${v} が基準の表にない行`);
  }
  for (const [name, re] of Object.entries(conds)) {
    const c = col(t, name);
    if (c >= 0) t.rows.forEach((r) => { if (!new RegExp(re, 'u').test(r[c] ?? '')) fail(`${label}: ${r[0]}: 列「${name}」が /${re}/ に合わない`); });
  }
}

// ── URL を開く呼び出しの確かめ。setting-up-e2e-testing の check-e2e-setup.mjs の CODE_EXT から checkOpenUrls までの写し。──
// 読むファイルの拡張子と、読むフォルダ(この中は node_modules と sessions も読む)。
const CODE_EXT = /\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;
const URL_ROOTS = ['tests', 'prep', 'services', '.e2e/try-files'];
// 画面の操作の受け手の名前(e2e の fixture の名前と、ブラウザの大域の名前)と、location を持つ大域の名前。
const SCREEN = ['app', 'page', 'window', 'location'];
const GLOBALS = ['window', 'document', 'globalThis', 'self'];
// 読んでよいパッケージ(node の組み込みと、e2e と、そのエンジン)。
const PACKAGES = /^(node:|e2e(\/|$)|@e2e-dev\/web(\/|$))/;

// コメントを空白に置き換える。strings が true のときは、文字列と正規表現のリテラルの中身も空白にする。テンプレートの文字列の ${…} の中はコードとして残す。
// 字の位置と行の番号が変わらないように、改行を残す。
function blankCode(s, strings = false) {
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
    if (c === '\n') { prev = ''; word = ''; } else if (/[\w$]/.test(c)) { word += c; prev = word; } else if (!/\s/.test(c)) { prev = c; word = ''; } else word = '';
  }
  return out;
}

// 呼び出しの括弧の中(開き括弧の位置から、対応する閉じ括弧まで)を、文字列の中身を空白にした字で数えて返す。
function argsSpan(bare, open) {
  let d = 0;
  for (let k = open; k < bare.length; k++) {
    if (bare[k] === '(') d++;
    else if (bare[k] === ')' && --d === 0) return [open, k + 1];
  }
  return [open, bare.length];
}

// 位置 end(. か [ の位置)の前の、. でつないだ名前の列を返す(例: window.location の [ 'window', 'location' ])。
// 前が ) か ] のとき(呼び出しの結果を受け手にする形)は null を返す。前に名前がないときは空の配列を返す。
function chainBefore(s, end) {
  const names = [];
  let k = end;
  for (;;) {
    while (k > 0 && /\s/.test(s[k - 1])) k--;
    if (s[k - 1] === '?') k--;
    if (names.length === 0 && /[)\]]/.test(s[k - 1] ?? '')) return null;
    const m = s.slice(0, k).match(/[A-Za-z_$][\w$]*$/);
    if (!m) return names;
    names.unshift(m[0]);
    k -= m[0].length;
    while (k > 0 && /\s/.test(s[k - 1])) k--;
    if (s[k - 1] !== '.' || s[k - 2] === '.') return names;
    k--;
  }
}

// ファイルの中で画面の操作の受け手を指す名前の集まりを返す。SCREEN の名前と、画面の受け手から分割代入か代入で受けた名前と、
// 分割代入で fixture の app か page を別の名前で受けた名前(({ app: ui }) の ui)を入れ、リテラル(文字列、数、テンプレート、配列、オブジェクト、true、false、null)で宣言した SCREEN の名前(const location = '受付')を外す。
function screenNames(s) {
  const names = new Set(SCREEN);
  const decls = [];
  for (const m of s.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?([^;\n]*)/g)) decls.push({ name: m[1], init: m[2] });
  const destr = [];
  for (const m of s.matchAll(/\{([^{}]*)\}\s*(=(?![=>])\s*(?:await\s+)?([A-Za-z_$][\w$.]*)?|\)\s*=>|\)\s*\{|,)/g)) destr.push({ body: m[1], src: m[3] ?? '' });
  const fromScreen = (expr) => { const root = expr.match(/^\s*([A-Za-z_$][\w$]*)/)?.[1]; return Boolean(root) && names.has(root) && !/^\s*[A-Za-z_$][\w$]*\s*\(/.test(expr); };
  for (let pass = 0; pass < 3; pass++) {
    for (const d of decls) {
      if (fromScreen(d.init)) names.add(d.name);
      else if (SCREEN.includes(d.name) && /^\s*(['"`\d[{]|true\b|false\b|null\b)/.test(d.init)) names.delete(d.name);
    }
    for (const d of destr) {
      for (const part of d.body.split(',')) {
        const m = part.trim().match(/^([A-Za-z_$][\w$]*)\s*(?::\s*([A-Za-z_$][\w$]*))?/);
        if (!m) continue;
        if ((d.src && fromScreen(d.src)) || ['app', 'page'].includes(m[1])) names.add(m[2] ?? m[1]);
      }
    }
  }
  return names;
}

// 名前の列(chainBefore の値)が、画面の操作の受け手かを見る。null(呼び出しの結果を受け手にする形)は、受け手を決められないので画面の受け手とする。
function isScreen(chain, names) {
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
function findOpenCalls(text) {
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
  const re = new RegExp(`\\.\\s*(?:${N})(?![\\w$])|\\[\\s*(['"\`])(?:${N})\\1\\s*\\]|(?<![.\\w$])(?:open|goto)(?![\\w$])|\\blocation\\s*\\.\\s*(?:assign|replace)(?![\\w$])`, 'g');
  const ENV = /^process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\+\s*/;
  let m;
  while ((m = re.exec(s))) {
    if (!code(m.index)) continue;
    const head = m[0][0];
    if (head === '.' || head === '[') { if (!isScreen(chainBefore(s, m.index), names)) continue; }
    else if (/^location/.test(m[0])) { if (!locScreen(m.index)) continue; }
    else if (!names.has(m[0])) continue;
    let at = m.index + m[0].length;
    const skip = () => { while (/\s/.test(s[at] ?? '')) at++; };
    skip();
    if (/^(open|goto)$/.test(m[0]) && /^\??\s*:(?!:)/.test(s.slice(at))) continue;
    if (s[at] !== '(') { bad(m.index, lineText(m.index)); continue; }
    at++;
    skip();
    const env = s.slice(at).match(ENV);
    if (env) at += env[0].length;
    const q = s[at];
    let end = -1;
    if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
    const lit = end < 0 ? '' : s.slice(at + 1, end).replace(/^\$\{\s*process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\}/, '');
    const holes = q === '`' ? [...lit.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]) : [];
    if (end < 0 || !/^\s*,?\s*\)/.test(s.slice(end + 1)) || holes.some((h) => /['"`?#&]/.test(h))) { bad(m.index, s.slice(at).split('\n')[0].replace(/\)\s*;?\s*$/, '').trim()); continue; }
    out.push({ at: m.index, line: lineOf(m.index), url: q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit, raw: lit });
  }
  for (const x of s.matchAll(/\[([^\]\n]*)\]\s*\(/g)) {
    if (!code(x.index) || /^\s*(['"`])[^'"`]*\1\s*$/.test(bare.slice(x.index + 1, x.index + 1 + x[1].length))) continue;
    if (isScreen(chainBefore(s, x.index), names)) bad(x.index, lineText(x.index));
  }
  for (const x of s.matchAll(/\blocation\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g)) {
    if (code(x.index) && !/\b(?:const|let|var)\s+$/.test(s.slice(0, x.index)) && locScreen(x.index)) bad(x.index, lineText(x.index));
  }
  for (const x of s.matchAll(/\[\s*(['"`])location\1\s*\]\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g)) {
    const c = chainBefore(s, x.index);
    if (code(x.index) && (c === null || names.has(c[0]) || GLOBALS.includes(c[0]))) bad(x.index, lineText(x.index));
  }
  for (const r of [/\bhistory\s*\.\s*(?:pushState|replaceState)\s*\(/g, /\.\s*(?:setContent|route)\s*\(/g]) {
    for (const x of s.matchAll(r)) if (code(x.index)) bad(x.index, lineText(x.index));
  }
  for (const x of s.matchAll(/\b(?:evaluate|addInitScript)\s*\(/g)) {
    if (!code(x.index)) continue;
    const [a, b] = argsSpan(bare, x.index + x[0].length - 1);
    const inStrings = [...s.slice(a, b)].map((ch, k) => (bare[a + k] === ch ? ' ' : ch)).join('');
    if (/location|goto\s*\(|open\s*\(/.test(inStrings)) bad(x.index, lineText(x.index));
  }
  for (const x of s.matchAll(/\{([^{}]*)\}\s*=(?![=>])\s*(?:await\s+)?([A-Za-z_$][\w$.]*)/g)) {
    if (!code(x.index) || !/(?<![.\w$])(?:open|goto|location)(?![\w$])/.test(bare.slice(x.index, x.index + x[0].length))) continue;
    if (isScreen(x[2].split('.').map((n) => n.trim()), names)) bad(x.index, lineText(x.index));
  }
  const seen = new Set();
  return out.sort((a, b) => a.at - b.at).filter((c) => (seen.has(`${c.at}`) ? false : seen.add(`${c.at}`)));
}

// ファイルが読む部品のパスを集める。型だけの import と export(import type、export type)は集めない。
// 戻り値: { at, line, spec } の配列。spec は、文字列のリテラルでないときと、createRequire の呼び出しのときは null。
function findImports(text) {
  const s = blankCode(text);
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const out = [];
  const re = /\b(?:import|export)\b[^;'"`]*?\bfrom\s*(['"])([^'"\n]*)\1|\bimport\s*(['"])([^'"\n]*)\3|\b(?:import|require)\s*\(\s*(?:(['"])([^'"\n]*)\5\s*,?\s*\)|(?!['"]))|\bcreateRequire\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    if (/^(?:import|export)\s+type\b/.test(m[0])) continue;
    out.push({ at: m.index, line: lineOf(m.index), spec: m[0].startsWith('createRequire') ? null : m[2] ?? m[4] ?? m[6] ?? null });
  }
  return out;
}

// 準備情報.json を読んだ値の ログイン.urls の loginUrl(ログインの画面の URL)と homeUrl(ログインのあとの最初の画面の URL)の値を返す。
// 戻り値: { login, home }。欄がないときは undefined、値が「なし」のときは null。
function loginUrlsFrom(info) {
  const u = info?.categories?.ログイン?.urls ?? {};
  const get = (k) => { const v = u[k]?.value; return typeof v !== 'string' ? undefined : v.trim() === 'なし' ? null : v.trim(); };
  return { login: get('loginUrl'), home: get('homeUrl') };
}

// URL の origin(小文字)を返す。origin を持たないときは空の字。
const originOf = (u) => u.trim().match(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i)?.[0]?.toLowerCase() ?? '';

// URL の origin を外し、# と ? で分け、クエリの「キー=値」をキーの順に並べた字にする。
function normalizeUrl(u) {
  const bare = u.trim().slice(originOf(u).length) || '/';
  const [base, ...hash] = bare.split('#');
  const [p, ...q] = base.split('?');
  const key = (x) => x.split('=')[0];
  const query = q.join('?').split('&').filter(Boolean).sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0)).join('&');
  return p + (query ? `?${query}` : '') + (hash.length > 0 ? `#${hash.join('#')}` : '');
}

// 型(値の入る区切りを :<名前> で書いた URL)に、開く URL(${…} を \u0000 にした字)が当たるかを見る。
// クエリも比べる。開く URL が origin を持つときは、型の origin と同じでなければ当たらない。
function urlMatches(pattern, url) {
  if (originOf(url) && originOf(url) !== originOf(pattern)) return false;
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = normalizeUrl(pattern).split(/(:[A-Za-z_][A-Za-z0-9_]*)/).map((x, i) => (i % 2 ? '[^/?#&=]+' : esc(x))).join('');
  return new RegExp(`^${re}$`, 'u').test(normalizeUrl(url));
}

// 前提条件の「だれ:」の語を、括弧(半角と全角)と鉤括弧の外の「、」で分け、空の語と「ログインしていない」を除いた呼び名の配列を返す。
// 括弧の中の「、」は、1 つの呼び名の説明の中の読点なので、呼び名を分けない。
function whoNames(pre) {
  const out = [''];
  let depth = 0;
  for (const c of pre.match(/だれ: ([^。]+)。/)?.[1] ?? '') {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '、' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'ログインしていない');
}

// 行の始まりを、前提条件の「画面:」と、列「手順」と「準備」の字から決める。括弧の中の読点のあとの語は読まない。戻り値: { kind, urls }。
// url: 括弧の頭が / か origin 付きの URL の画面。urls はその URL。api: 「外部:」でない「なし(…)」(API だけの行)と、「画面:」のない行。urls は空。
// external: 「なし(外部: …)」で、手順の「」の中か、準備の「<名前>URL: <URL>。」に、/ か origin 付きの URL を持つ行。urls はその URL(テストケースが決めた URL)。
// undecided: 括弧の中が仮-番号の画面と、括弧のない画面と、URL を持たない「なし(外部: …)」。テストケースが始まりの URL を決めていないので、urls は空。
function startOf(pre, steps = '', prep = '') {
  const isUrl = (u) => /^(https?:\/\/|\/)/.test(u);
  const v = pre.match(/画面: ([^。]+)。/)?.[1]?.trim() ?? '';
  if (v === '' || (v.startsWith('なし') && !/^なし[(（]外部:/.test(v))) return { kind: 'api', urls: [] };
  if (v.startsWith('なし')) {
    const urls = [...new Set([...[...steps.matchAll(/「([^」]*)」/g)].map((m) => m[1].trim()), ...[...prep.matchAll(/URL: ([^。\s]+)。/g)].map((m) => m[1])].filter(isUrl))];
    return { kind: urls.length > 0 ? 'external' : 'undecided', urls };
  }
  const inner = v.match(/[(（]([^)）]*)[)）]$/)?.[1]?.split('、')[0]?.trim() ?? '';
  return isUrl(inner) ? { kind: 'url', urls: [inner] } : { kind: 'undecided', urls: [] };
}

// テストケースの md の行から、ID ごとの開いてよい URL(startOf の urls)を作る。テストケースが始まりの URL を決めていない行は、
// どの URL も開かせない(その行は、表「テストケースの修正の提案」に回し、準備の検査 6 の undecided が確かめる)。戻り値: ID から URL の配列への Map。
function startUrls(cases) {
  const urls = new Map();
  for (const { id, pre, steps, prep } of cases) urls.set(id, startOf(pre, steps, prep).urls);
  return urls;
}

// テストのファイルと準備の部品の、画面を開く呼び出しと、読む部品のパスを確かめる。
// 引数: stage は工程の語。cases はテストケースの md の行の { id, pre, steps, prep }(列「前提条件」「手順」「準備」の字)。
// files は { path, text } の配列(path は e2e のフォルダからの / で区切ったパス。tests/auth.setup.e2e.ts も入れる)。
// login は loginUrlsFrom の値({ login, home })。roots は読むフォルダ(既定は URL_ROOTS)。
// ID の目印は、tests/ の直下の <工程>-<ID>.e2e.* と、.e2e/try-files/ の直下の 試し-<ID>.e2e.* のファイルの名前と、
// tests/準備の確かめ-<工程>.e2e.* の中の describe('[準備] <工程>-<ID>' の呼び出しの括弧の中だけとする。
// ID のある呼び出しは、その ID の「画面:」の URL 1 つと、clearState( か credentials.user( の呼び出しのあとのログインの画面だけを開いてよい。
// tests/auth.setup.e2e.ts は、準備情報のログインの画面と、ログインのあとの最初の画面だけを開いてよい。ほかの呼び出しは、すべて違反。違反は、ファイルの 1 行に 1 つだけ出す。
// 読む部品のパスは、相対のパス(roots の中のファイルで、テストのファイルでないもの)と、PACKAGES のパッケージだけを許す(e2e のフォルダの直下は、型だけの import で読む)。
// 戻り値: 違反の行(「<ファイル>:<行>: <URL かリテラルでない引数の字>(<開いてよい URL>)」、読む部品の行、準備情報の欄の抜け)の配列。
function checkOpenUrls({ stage, cases, files, login, roots = URL_ROOTS }) {
  const urls = startUrls(cases);
  const out = [];
  for (const [k, v] of [['loginUrl', login.login], ['homeUrl', login.home]]) if (v === undefined) out.push(`準備情報.json に、ログイン.urls.${k} の値がない`);
  const loginUrl = login.login ?? null;
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ids = cases.map((c) => c.id);
  const alt = [...ids].sort((a, b) => b.length - a.length).map(esc).join('|');
  const byName = new RegExp(`^(?:tests/${esc(stage)}|\\.e2e/try-files/試し)-(${alt})\\.e2e\\.[a-z]+$`, 'u');
  const prepFile = new RegExp(`^tests/準備の確かめ-${esc(stage)}\\.e2e\\.[a-z]+$`, 'u');
  const mark = new RegExp(`\\bdescribe\\s*\\(\\s*(['"\`])\\[準備\\] ${esc(stage)}-(${alt})\\1`, 'gu');
  const list = (us) => (us.length > 0 ? us.join('、') : 'なし');
  const inside = (p) => roots.some((r) => p === r || p.startsWith(`${r}/`));
  for (const f of files) {
    const s = blankCode(f.text);
    const bare = blankCode(f.text, true);
    const auth = f.path === 'tests/auth.setup.e2e.ts';
    const own = ids.length > 0 ? f.path.match(byName)?.[1] : undefined;
    const groups = !own && ids.length > 0 && prepFile.test(f.path) ? [...s.matchAll(mark)].map((m) => { const [a, b] = argsSpan(bare, s.indexOf('(', m.index)); return { a, b, id: m[2] }; }) : [];
    const said = new Set();
    for (const c of findOpenCalls(f.text)) {
      if (said.has(c.line)) continue;
      const id = own ?? groups.find((g) => g.a <= c.at && c.at < g.b)?.id;
      const allowed = auth ? [login.login, login.home].filter(Boolean) : id ? urls.get(id) ?? [] : [];
      const relogin = Boolean(id) && loginUrl !== null && /\b(clearState|credentials\s*\.\s*user)\s*\(/.test(bare.slice(0, c.at));
      if (c.url !== null && (allowed.some((p) => urlMatches(p, c.url)) || (relogin && urlMatches(loginUrl, c.url)))) continue;
      const note = auth ? `auth.setup が開いてよい URL: ${list(allowed)}` : id ? `${id} が開いてよい URL: ${list(allowed)}` : 'テストケースの ID を持たない部品は URL を開かない';
      out.push(`${f.path}:${c.line}: ${c.raw}(${note})`);
      said.add(c.line);
    }
    for (const x of findImports(f.text)) {
      const where = `${f.path}:${x.line}:`;
      if (x.spec === null) { const raw = s.slice(x.at).split('\n')[0].trim(); out.push(`${where} ${raw}(${raw.startsWith('createRequire') ? 'createRequire で部品を読まない' : '読む部品のパスが文字列のリテラルでない'})`); continue; }
      if (PACKAGES.test(x.spec)) continue;
      if (!x.spec.startsWith('.')) { out.push(`${where} import ${x.spec}(パッケージは node: と e2e と @e2e-dev/web だけを読み、ほかは ${roots.join('、')} の中の相対のパスで読む)`); continue; }
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(f.path), x.spec));
      if (!to.includes('/') && !to.startsWith('..')) out.push(`${where} import ${x.spec}(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)`);
      else if (!inside(to)) out.push(`${where} import ${x.spec}(${roots.join('、')} の外の部品を読まない)`);
      else if (/\.e2e(\.[a-z]+)?$/.test(to)) out.push(`${where} import ${x.spec}(テストのファイルを部品として読まない)`);
    }
  }
  return out;
}
// ── URL を開く呼び出しの確かめ、ここまで ──

// ── 値と画面の URL を決めていない行の確かめ。setting-up-e2e-testing の check-e2e-setup.mjs と automating-e2e-test-execution の check-preparation-gates.mjs に、ここから undecidedRows までを同じ形で写す。──
// 引数: a はテストケースの md の最初の表、b は突き合わせの最初の表、p は表「テストケースの修正の提案」か undefined(どれも { cols, rows })。列があることは、呼ぶ側が確かめる。
// 値を決めていない行: 列「準備」「手順」「期待結果」と、前提条件の「画面:」のほかに仮-番号を持つ行。画面の URL を決めていない行: startOf の kind が
// undecided の行(仮-番号の画面と、括弧のない画面と、URL を持たない「なし(外部: …)」)。どちらも種類に「値を決めていない」を持ち、
// 値を決めていない行(種類に「値を決めていない」を持ち、画面の URL を決めていない行でない行を含む)は根拠が「テストケースが値を決めていない」で、
// 画面の URL を決めていない行は根拠が「テストケースが画面の URL を決めていない」で始まる、同じ ID の提案の行を持つ。
// 戻り値: 違反の行の配列。
function undecidedRows(a, b, p) {
  const at = (t, n) => (t ? t.cols.indexOf(n) : -1);
  const [ic, pc, kc, bid, pid, pr] = [at(a, 'ID'), at(a, '前提条件'), at(b, '種類'), at(b, 'ID'), at(p, 'ID'), at(p, '根拠')];
  const cells = ['準備', '手順', '期待結果'].map((n) => [n, at(a, n)]);
  const has = (id, word) => pid >= 0 && pr >= 0 && p.rows.some((x) => x[pid] === id && (x[pr] ?? '').startsWith(word));
  const out = [];
  for (const r of a.rows) {
    const row = b.rows.find((x) => x[bid] === r[ic]);
    if (!row) continue;
    const pre = r[pc] ?? '';
    const onScreen = startOf(pre, r[at(a, '手順')] ?? '', r[at(a, '準備')] ?? '').kind === 'undecided';
    const temp = cells.filter(([, c]) => /仮-\d+/.test(r[c] ?? '')).map(([n]) => n);
    if (/仮-\d+/.test(pre.replace(/画面: [^。]+。/, ''))) temp.push('前提条件');
    const kind = (row[kc] ?? '').split('、').includes('値を決めていない');
    const where = [...temp, ...(onScreen ? ['前提条件の「画面:」'] : [])];
    if (where.length > 0 && !kind) out.push(`${r[ic]}: 列「${where.join('」「')}」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない`);
    if ((temp.length > 0 || (kind && !onScreen)) && !has(r[ic], 'テストケースが値を決めていない')) out.push(`${r[ic]}: テストケースが値を決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが値を決めていない」で始まるこの ID の行がない`);
    if (onScreen && !has(r[ic], 'テストケースが画面の URL を決めていない')) out.push(`${r[ic]}: 前提条件の「画面:」の URL をテストケースが決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが画面の URL を決めていない」で始まるこの ID の行がない`);
  }
  return out;
}
// ── 値と画面の URL を決めていない行の確かめ、ここまで ──

// setting-up-e2e-testing の確かめ undecided の untriedRows と同じ確かめ。前提条件の「画面:」の URL をテストケースが決めていない行(startOf の kind が
// undecided の行)と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行が、試しのテストのファイル(tests/ と .e2e/try-files/ の 試し-<ID>.e2e.*)を持たないかを見る。戻り値: 違反の行の配列。
function untriedRows(a) {
  const [ic, pc, sc, rc] = ['ID', '前提条件', '手順', '準備'].map((n) => a.cols.indexOf(n));
  const names = ['tests', '.e2e/try-files'].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).map((f) => `${d}/${f}`) : []));
  const out = [];
  for (const r of a.rows) {
    const pre = r[pc] ?? '';
    const why = startOf(pre, r[sc] ?? '', r[rc] ?? '').kind === 'undecided' ? '前提条件の「画面:」の URL をテストケースが決めていない行' : [...whoNames(pre), pre.match(/データ: (.+)。\s*$/)?.[1] ?? ''].some((n) => /仮-\d+/.test(n)) ? '前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)' : '';
    if (!why) continue;
    for (const f of names.filter((n) => new RegExp(`/試し-${r[ic].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.e2e\\.[a-z]+$`, 'u').test(n))) out.push(`${r[ic]}: ${why}に、試しのテストのファイル ${f} がある(試しを書かず、修正の提案だけにする)`);
  }
  return out;
}

// report.json の選んだテストのすべてが合格し、時々落ちたテストも、止まったテストもない。
function checkReport(file) {
  const r = readJson(file).run ?? {};
  const s = r.summary ?? {};
  if (r.status !== 'passed') fail(`${file}: run.status が ${r.status}`);
  for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) fail(`${file}: summary.${k} が ${s[k]}`);
  if (!(s.selected > 0) || s.passed !== s.selected) fail(`${file}: summary.passed が ${s.passed}、selected が ${s.selected}`);
  if ((r.errors ?? []).length > 0) fail(`${file}: run.errors が ${r.errors.length} 件`);
}

// 準備情報のカテゴリー cat の配列の欄 key を返す。配列でないときは違反にし、空の配列を返す。
const listOf = (info, cat, key) => { const v = info?.categories?.[cat]?.[key]; if (Array.isArray(v)) return v; fail(`${INFO} に、配列 ${cat}.${key} がない`); return []; };
// 行が欄 notCreated(作らない理由)を持ち、key(呼び名か条件)が仮-番号を持つか。テストケースが利用者かデータを決めていない行は、作らずに残してよい。
const unmade = (key, r) => typeof r?.notCreated === 'string' && r.notCreated.trim() !== '' && /仮-\d+/.test(key ?? '');
const DONE = 'できている';
// 値を囲む ` を外した字と、中身が空か「<…>」の山かっこのまま(雛形の字のまま)かを見る関数。決まりは setting-up-e2e-testing の check-e2e-setup.mjs と同じ。
const bareValue = (v) => String(v ?? '').trim().replace(/^`(.*)`$/u, '$1').trim();
const JA_CHAR = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const placeholder = (v) => { const b = bareValue(v); return /^<.*>$/su.test(b) && !b.includes('</') && JA_CHAR.test(b.slice(1, -1).replace(/"[^"]*"|'[^']*'/gu, '')); };
const unfilled = (v) => bareValue(v) === '' || placeholder(v);
const ALL_ACCOUNTS = 'アカウント.accounts';
const ALL_KEYS = ['name', 'e2eName', 'kind', 'use', 'role', 'team', 'username', 'passwordVar', 'howCreated', 'howToAdd', 'status'];
// アカウント.accounts の欄 kind の値(setting-up-e2e-testing の build-preparation-info.mjs の ACCOUNT_KINDS と同じ)。
const KIND_NEW = 'テスト専用の利用者';
const KIND_EXISTING = '既にある利用者';
// テスト専用の利用者を足す作り方。kind が「テスト専用の利用者」の行の欄 howCreated は、このどれかで始まる(setting-up-e2e-testing の check-e2e-setup.mjs と同じ)。
const HOW_CREATED = ['e2e の seed で足す', 'サービスが起動のときに', 'テストの中で作る', 'ユーザーが足した'];
// パスワードを、使う人が置くパスワードのファイルから読む行か。既にある利用者(テストケースの md が字のまま書いたパスワードの持ち主を含む)と、作り方が「ユーザーが足した」で始まる行。
const fromFile = (r) => bareValue(r?.kind) === KIND_EXISTING || String(r?.howCreated ?? '').startsWith('ユーザーが足した');
// アカウント.accounts の行ごとに、欄がすべて埋まり、e2e の名前が英小文字と数字と - で行ごとに違い、パスワードの変数が e2e の名前から決まる名前かを見る。
// 欄 kind は「テスト専用の利用者」か「既にある利用者」で、欄 use は「使う」か、「使わない: 」のあとに理由を持つ字。
// kind が「テスト専用の利用者」の行は、ユーザー名が e2e- で始まり、作り方が HOW_CREATED のどれかで始まる(テストケースの md が字のまま書いたパスワードの持ち主は、既にある利用者とする)。
// kind が「既にある利用者」の行は、作り方が「既にある」で始まる。パスワードのファイルから読む行(fromFile)で use が「使う」の行は、アカウント.passwordFile の値が「ない」でない。
// アカウント.passwordFile が「ない」でないときは、パスワードのファイルから読む use が「使う」の行(fromFile)が 1 行以上ある。
// 決まりは setting-up-e2e-testing の check-e2e-setup.mjs の checkAllAccounts と同じ(絶対のパスでない値は、準備の検査 9 が passwordFilePath で呼び出しの誤り(終了コード 2)にする)。
// 引数: rows は アカウント.accounts、passwordFile は アカウント.passwordFile の値(欄がないときは undefined)。
// 戻り値: アカウント.accounts の e2e の名前の集まり。
function checkAllAccounts(rows, passwordFile) {
  const names = new Set();
  const noFile = passwordFile === undefined || bareValue(passwordFile) === 'ない';
  const fileWord = passwordFile === undefined ? 'ない' : '「ない」';
  if (rows.length === 0) fail(`${ALL_ACCOUNTS} が 0 行(アプリの役割と所属の組ごとの、テスト用のアカウントをすべて書く)`);
  for (const r of rows) {
    const e = String(r?.e2eName ?? '');
    for (const k of ALL_KEYS) if (unfilled(r?.[k])) fail(`${ALL_ACCOUNTS} ${e || '(e2e の名前が空)'}: 欄 ${k} が空か「<…>」のまま`);
    if (!/^[a-z0-9-]+$/.test(e)) fail(`${ALL_ACCOUNTS} ${e}: e2e の名前が、英小文字と数字と - だけの字でない`);
    if (names.has(e)) fail(`${ALL_ACCOUNTS} ${e}: e2e の名前が 2 行以上にある`);
    names.add(e);
    const want = `E2E_USER_${e.toUpperCase().replaceAll('-', '_')}_PASSWORD`;
    if (bareValue(r?.passwordVar) !== want) fail(`${ALL_ACCOUNTS} ${e}: パスワードの変数が「${bareValue(r?.passwordVar)}」で、${want} でない`);
    const kind = bareValue(r?.kind);
    const use = bareValue(r?.use);
    if (!unfilled(r?.kind) && ![KIND_NEW, KIND_EXISTING].includes(kind)) fail(`${ALL_ACCOUNTS} ${e}: 欄 kind が「${kind}」で、「${KIND_NEW}」か「${KIND_EXISTING}」でない`);
    if (!unfilled(r?.use) && use !== '使う' && !/^使わない: \S/u.test(use)) fail(`${ALL_ACCOUNTS} ${e}: 欄 use が「${use}」で、「使う」か「使わない: <理由>」(理由が空でない)でない`);
    if (kind === KIND_NEW) {
      if (!/^e2e-/.test(bareValue(r?.username))) fail(`${ALL_ACCOUNTS} ${e}: kind が「${KIND_NEW}」で、ユーザー名が e2e- で始まらない(テスト専用の利用者のユーザー名の頭に、目印 e2e- を付ける)`);
      if (!HOW_CREATED.some((h) => String(r?.howCreated ?? '').startsWith(h))) fail(`${ALL_ACCOUNTS} ${e}: kind が「${KIND_NEW}」で、作り方が「${HOW_CREATED.join('」「')}」のどれでも始まらない(テスト専用の利用者を足す作り方を書く。テストケースの md が字のまま書いたパスワードの持ち主は、kind を「${KIND_EXISTING}」にする)`);
    } else if (kind === KIND_EXISTING) {
      if (!String(r?.howCreated ?? '').startsWith('既にある')) fail(`${ALL_ACCOUNTS} ${e}: kind が「${KIND_EXISTING}」で、作り方が「既にある」で始まらない`);
    }
    if (use === '使う' && noFile && fromFile(r)) fail(`${ALL_ACCOUNTS} ${e}: パスワードのファイルから読む行(既にある利用者か、作り方がユーザーが足したの行)で use が「使う」なのに、アカウント.passwordFile が${fileWord}(パスワードのファイルが渡されないときは、use を「使わない: <理由>」にする)`);
  }
  if (!noFile && !rows.some((r) => bareValue(r?.use) === '使う' && fromFile(r))) fail(`アカウント.passwordFile が「${bareValue(passwordFile)}」なのに、パスワードのファイルから読む use が「使う」の行(既にある利用者と、作り方がユーザーが足したの行)がない(1 人も使わないときは、passwordFile を「ない」にする)`);
  return names;
}
// アカウント.accounts の行の use が「使わない」で始まるか。
const off = (r) => bareValue(r?.use).startsWith('使わない');
// アカウント.accounts の use が「使わない」で始まる行の e2e の名前を、アカウント.usages で指す行の caseIds の ID と、その accounts の行の欄 caseIds
// (「データ:」か準備か手順で使う ID。アカウント.usages に行がない「データ:」の利用者の ID)ごとに、[ID, e2e の名前, use の値] の配列を返す(setting-up-e2e-testing の unusedIds と同じ ID)。
// その ID のテストは、このスキルがパスワードを読まず書かないのでログインできず、準備の検査 5 と 8 は、その ID の群と状態を求めない。
function unusedRows(info) {
  const accounts = Array.isArray(info?.categories?.アカウント?.accounts) ? info.categories.アカウント.accounts : [];
  const usages = Array.isArray(info?.categories?.アカウント?.usages) ? info.categories.アカウント.usages : [];
  const ids = (r) => (Array.isArray(r?.caseIds) ? r.caseIds : []);
  const out = [];
  for (const a of accounts.filter(off)) for (const id of [...new Set([...usages.filter((x) => x?.e2eName === a?.e2eName).flatMap(ids), ...ids(a)])]) out.push([id, a.e2eName, bareValue(a.use)]);
  return out;
}
const unusedIds = (info) => new Set(unusedRows(info).map(([id]) => id));
// 準備情報.json を読んだ値を返す。ないときと JSON でないときは null。
const infoOrNull = () => { try { return JSON.parse(fs.readFileSync(INFO, 'utf8')); } catch { return null; } };
// 環境変数のファイル(.env.local とパスワードのファイル)の字を node:util の parseEnv で読み、[名前, 値] の配列を返す(引用符と注記の扱いは parseEnv に従う)。
const envPairs = (text) => Object.entries(parseEnv(text));
// e2e のフォルダを持つ git のリポジトリの一番上のフォルダの実のパスを返す。git のリポジトリでないときは null。
function repoTop() {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  return r.status === 0 ? fs.realpathSync(r.stdout.trim()) : null;
}
// 準備情報の アカウント.passwordFile の値から、パスワードのファイルの絶対パスを返す。値が空か「ない」のときと、欄がないときと、絶対のパスでないときは null。
// アカウント.passwordFile は「ない」か絶対のパスとし(setting-up-e2e-testing と同じ)、絶対のパスでない値は、準備の検査 8 が checkAllAccounts で違反にする。
function passwordFilePath(info) {
  const p = bareValue(info?.categories?.アカウント?.passwordFile?.value);
  if (!p || p === 'ない') return null;
  if (!path.isAbsolute(p) && !/^[A-Za-z]:[\\/]/.test(p)) throw new Unreadable('準備情報の アカウント.passwordFile が「ない」でも絶対のパスでもない(check-password-file.mjs が出す path を書く)');
  return p;
}
// 準備情報の アカウント.passwordFile が指すパスワードのファイルの [名前, 値] の配列を返す。値が「ない」のときと、欄がないときは空の配列。
// setting-up-e2e-testing の check-e2e-setup.mjs と同じく、ファイルがないときは違反にして空の配列を返し、値が絶対のパスでないときと、ファイルを読めないときは、
// 読めない理由(EPERM ほか)を持つ誤りを投げ、その準備の検査を終了コード 2 にする(サンドボックスの外で実行し直すため)。値は返すだけで、出さない。
function passwordFilePairs(info) {
  const p = passwordFilePath(info);
  if (!p) return [];
  if (!fs.existsSync(p)) { fail(`パスワードのファイル ${p}(準備情報の アカウント.passwordFile)がない(使う人が置くか、step 5-1 で use を決め直す)`); return []; }
  let text;
  try { text = fs.readFileSync(p, 'utf8'); } catch (e) { throw new Unreadable(`パスワードのファイル ${p}(準備情報の アカウント.passwordFile)を読めない(${e.code})`); }
  return envPairs(text);
}
// .env.local とパスワードのファイルの両方にある変数の名前を、違反にする(名前だけを出し、値は出さない)。
function sameNames(local, file) {
  const inLocal = new Set(local.map(([n]) => n));
  for (const n of new Set(file.map(([k]) => k))) if (inLocal.has(n)) fail(`変数 ${n} が、.env.local とパスワードのファイル(準備情報の アカウント.passwordFile)の両方にある(1 か所だけに置く)`);
}

// npm を、シェルを通さずに引数の配列で起動する。Windows では npm の実体の npm-cli.js を node で起動する。
const NPM_CLI = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
function npm(args) {
  const r = process.platform === 'win32'
    ? spawnSync(process.execPath, [NPM_CLI, ...args], { encoding: 'utf8' })
    : spawnSync('npm', args, { encoding: 'utf8' });
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}\n${r.error?.code ?? ''}`;
  const blocked = out.match(/EPERM|Operation not permitted|ECONNREFUSED/);
  if (r.status !== 0 && blocked) fail(`サンドボックスが止めた印: ${blocked[0]}`);
  return { status: r.status, out };
}
// e2e のテストを実行し、終了コードと、その実行が書いた report.json を確かめる。
function runAndReport(args, report) {
  const r = npm(args);
  if (r.status !== 0) fail(`npm ${args.join(' ')} の終了コードが ${r.status}`);
  if (!fs.existsSync(report)) { fail(`${report} がない`); return []; }
  checkReport(report);
  return results([report]).filter((x) => x.kind === 'test');
}

// ── 件数の確かめ。automating-e2e-test-execution の check-preparation-gates.mjs の準備の検査 5 に、ここから checkCounts までを同じ形で写す。──
// 引数: file は counts.json、report は試しを全件実行したときの report.json、infoFile は準備情報.json(どれも e2e のフォルダからのパス)。
// startedAt が report.json の実行(run.startedAt から report.json を書いた時刻まで)の中の時刻で、tables(DB のカタログから取った表の一覧)が 1 つ以上あり、
// before と after の表の集まりが tables と同じで、件数が 0 以上の整数で、表ごとに同じ。準備情報の データ.counting.dbFile がファイルを指すときは、
// そのファイルの表の一覧を node:sqlite で読み、tables と比べる。データ.counting.listQuery の文が、counts.json の listQuery と同じで、prep/ か services/ の
// コードの中にあり、tables の表の名前を引用符で囲んで持たない。データ.cleanupRows(消す行がないときは空の配列)の行の表(name)が
// tables にあり、counts.json の removed(removeLoginRows の戻り値。表ごとの消した行の数)の表が、cleanupRows の表で、数が 0 以上の整数である。counts.json がないときも違反にする。
// 戻り値: 違反の行の配列。
async function checkCounts(file, report, infoFile) {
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
    const code = walk(['prep', 'services']).filter((f) => CODE_EXT.test(f)).map((f) => read(f));
    if (!code.some((x) => x.includes(query))) fail(`準備情報の データ.counting.listQuery が、prep/ と services/ のコードの中にない(listTables が、この文で問い合わせる)`);
  }
  if (dbFile && dbFile !== 'なし') {
    if (!fs.existsSync(dbFile)) fail(`${dbFile}: 準備情報の データ.counting.dbFile のファイルがない(サービスは、止めるときに表の写し logs/counts-db.sqlite を残す)`);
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

// setting-up-e2e-testing が作る実行の結果のファイルと、それを作る setting-up-e2e-testing の step。
const MADE_BY = {
  'results/setup/report.json': 'step 7-5 の npm run e2e -- run tests/auth.setup.e2e.ts --output results/setup(この準備の検査 4 も同じコマンドで作る)',
  'results/prep/report.json': 'step 7-5 の npm run prep:check(この準備の検査 5 も同じコマンドで作る)',
  'results/try/report.json': 'step 8-5 の npm run e2e -- run --tag try --output results/try',
};
// 実行の結果のファイルがないときは、ないファイルの名前と、それを作る setting-up-e2e-testing の step を持つ誤りを投げる(終了コード 2)。
// .env.local もないときは、テストのログインが落ちて report.json が書かれなかったことがあるので、.env.local を書く step 7-4 も出す。
function needResult(file) {
  if (fs.existsSync(file)) return;
  const env = fs.existsSync('.env.local') ? '' : '。.env.local もない(テスト専用の利用者の乱数のパスワードは、setting-up-e2e-testing の step 7-4 で、使う人が write-env-local.mjs のコマンドを実行して書く)';
  throw new Unreadable(`${file} がない(setting-up-e2e-testing の ${MADE_BY[file]} で作る${env})`);
}

const GATES = [
  // 準備の検査 1: 版が固定の形で、lockfile の版と同じで、.npmrc が 2 つの設定を持つ(setting-up-e2e-testing の確かめ pins と同じ)。
  // node_modules が、環境に既に入っている e2e の node_modules へのリンクのとき(setting-up-e2e-testing の step 7-2 の、既に入っている e2e を使う形)は、package-lock.json を求めず、
  // リンク先の node_modules/<名前>/package.json の版が、package.json の版と同じかを見る(package-lock.json があるときは、それとも比べる)。
  ['pins', () => {
    const p = readJson('package.json');
    const deps = { ...p.dependencies, ...p.devDependencies };
    let linked = false;
    try { linked = fs.lstatSync('node_modules').isSymbolicLink(); } catch { linked = false; }
    const lock = linked && !fs.existsSync('package-lock.json') ? null : readJson('package-lock.json');
    if (!deps.e2e) fail('package.json に e2e がない');
    for (const [n, v] of Object.entries(deps)) {
      if (!/^\d+\.\d+\.\d+$/.test(v)) fail(`package.json: ${n} の版「${v}」が、^ や ~ のない版の形でない`);
      if (lock) {
        const got = lock.packages?.[`node_modules/${n}`]?.version;
        if (got !== v) fail(`package-lock.json: ${n} の版が ${got}`);
      }
      if (linked) {
        let got;
        try { got = JSON.parse(fs.readFileSync(path.join('node_modules', n, 'package.json'), 'utf8')).version; } catch { got = undefined; }
        if (got !== v) fail(`node_modules(環境の node_modules へのリンク): ${n} の版が ${got}`);
      }
    }
    const rc = read('.npmrc').split('\n').map((s) => s.trim());
    for (const k of ['save-exact=true', 'engine-strict=true']) if (!rc.includes(k)) fail(`.npmrc に ${k} がない`);
  }],
  // 準備の検査 2: e2e の telemetry の出力が Status: disabled を持ち、保存した設定が止めた状態。
  ['telemetry', () => {
    const r = npm(['run', 'e2e', '--', 'telemetry']);
    if (r.status !== 0 || !/Status: disabled/.test(r.out)) fail('npm run e2e -- telemetry の出力が「Status: disabled」を持たない');
    if (readJson('.config/e2e/telemetry.json').enabled !== false) fail('.config/e2e/telemetry.json の enabled が false でない');
  }],
  // 準備の検査 3: e2e を実行できる。
  ['doctor', () => {
    const r = npm(['run', 'e2e', '--', 'doctor', '--json']);
    if (r.status !== 0) fail(`npm run e2e -- doctor --json の終了コードが ${r.status}`);
  }],
  // 準備の検査 4: setup と、保存したログインの状態を戻すテストが合格する。
  ['setup', () => {
    runAndReport(['run', 'e2e', '--', 'run', 'tests/auth.setup.e2e.ts', '--output', 'results/setup'], 'results/setup/report.json');
  }],
  // 準備の検査 5: テストデータの計画の行がテストケースの md と 1 行ずつ同じで、消し方が空でなく、準備の実行と群「[準備] <工程>-<ID>」が合格し、
  // 試しを全件実行したとき(results/try/report.json)に数えた、サービスの起動のときと実行の終わりの、DB のカタログから取った表ごとの件数が、0 以上の整数で同じ。
  // 使わないアカウントの ID(unusedIds)の行の群は求めない(setting-up-e2e-testing の確かめ prep と同じ)。
  ['計画と prep', async () => {
    const plan = table(PLAN, '-');
    checkTable(plan, PLAN, ['ID', table(MD, '-'), 'ID'], { 作るデータ: '.', 消し方: '.', 読むデータ: '.', fixture: '.' });
    const rs = runAndReport(['run', 'prep:check'], 'results/prep/report.json');
    const c = col(plan, '作るデータ');
    const skip = unusedIds(infoOrNull());
    for (const r of plan.rows) {
      if (c < 0 || r[c] === 'なし' || skip.has(r[0])) continue;
      const name = `[準備] ${stage}-${r[0]}`;
      const mine = rs.filter((x) => x.titlePath?.[0] === name);
      if (mine.length === 0) fail(`${r[0]}: 「${name}」のテストがない`);
      for (const x of mine) if (x.status !== 'passed') fail(`${r[0]}: ${x.status}`);
    }
    needResult(TRY_REPORT);
    (await checkCounts(COUNTS, TRY_REPORT, INFO)).forEach(fail);
  }],
  // 準備の検査 6: 突き合わせのすべての行が種類と扱いを持ち、表「テストケースの修正の提案」が決まった列を持つ。テストケースが決めていない値をアプリから埋めた種類「埋める」は違反。
  // このスキルは、人が setting-up-e2e-testing のあとに列「承認」を書いてから実行するので、確かめ proposals(承認が空か前の写しと同じ)は実行せず、
  // 承認が空か「しない」であることを確かめる。承認が「する」の提案は、元の md に入れてから実行し直すもので、このスキルは提案をどのファイルにも入れないので、違反とする。
  // setting-up-e2e-testing の確かめ undecided と同じ確かめ(undecidedRows)も実行する。
  ['突き合わせ', () => {
    checkTable(table(MATCH, '-'), MATCH, ['ID', table(MD, '-'), 'ID'], {
      種類: '^(一致|値を決めていない|できない|不一致)(、(値を決めていない|できない|不一致))*$',
      扱い: '^期待結果のまま書く$',
      アプリの実際: '.',
      不具合の候補: '^(はい|いいえ|割れたまま)$',
      根拠: '.',
    });
    checkTable(table(MATCH, PROPOSAL), `${MATCH} の${PROPOSAL}`, null, { ID: '.', 元の文: '.', 直す案: '.', 根拠: '.', 承認: '^(しない)?$' }, true);
    const a = table(MD, '-');
    const b = table(MATCH, '-');
    if ([['ID', a], ['前提条件', a], ['準備', a], ['手順', a], ['期待結果', a], ['種類', b], ['ID', b]].some(([n, t]) => col(t, n) < 0)) return;
    undecidedRows(a, b, table(MATCH, PROPOSAL)).forEach((m) => fail(`${MATCH}: ${m}`));
    untriedRows(a).forEach(fail);
  }],
  // 準備の検査 7: つながる前の行が「なし」の行はつながりが「なし」で、ほかの行は「合う」か「合わない」か「割れたまま」。
  // 「合わない」の行は、突き合わせの表「テストケースの修正の提案」に、同じ ID の行を持つ。
  // つながりか不具合の候補が「割れたまま」(判定者を足しても同数のまま)の行は、根拠が「判定が割れたまま」で始まる同じ ID の提案の行を持つ。
  ['つながり', () => {
    const a = table(MD, '-');
    const b = table(MATCH, '-');
    const prev = col(a, 'つながる前の行');
    const ln = col(b, 'つながり');
    const bid = col(b, 'ID');
    if (prev < 0 || ln < 0 || bid < 0) return;
    const p = tables(read(MATCH)).find((x) => x.head === PROPOSAL);
    const pid = p ? p.cols.indexOf('ID') : -1;
    const pwhy = p ? p.cols.indexOf('根拠') : -1;
    const bug = b.cols.indexOf('不具合の候補');
    const split = (id) => pid >= 0 && pwhy >= 0 && p.rows.some((x) => x[pid] === id && String(x[pwhy] ?? '').startsWith('判定が割れたまま'));
    for (const r of a.rows) {
      const row = b.rows.find((x) => x[bid] === r[0]);
      if (!row) { fail(`${r[0]}: 突き合わせの行がない`); continue; }
      const ok = r[prev] === 'なし' ? row[ln] === 'なし' : /^(合う|合わない|割れたまま)$/.test(row[ln]);
      if (!ok) fail(`${r[0]}: つながる前の行が「${r[prev]}」で、つながりが「${row[ln]}」`);
      if (row[ln] === '合わない' && !(pid >= 0 && p.rows.some((x) => x[pid] === r[0]))) fail(`${r[0]}: つながりが「合わない」で、表「${PROPOSAL}」にこの ID の行がない`);
      for (const [label, v] of [['つながり', row[ln]], ['不具合の候補', bug >= 0 ? row[bug] : '']]) if (v === '割れたまま' && !split(r[0])) fail(`${r[0]}: ${label}が「割れたまま」で、表「${PROPOSAL}」に、根拠が「判定が割れたまま」で始まるこの ID の行がない`);
    }
    checkTable(b, MATCH, null, { つながり: '^(合う|なし|合わない|割れたまま)$' });
  }],
  // 準備の検査 8: setting-up-e2e-testing の確かめ accounts、needs、verified と同じ確かめ。準備情報.json を読む。
  // accounts: アカウント.accounts の行ごとに、checkAllAccounts の決まり(欄、e2e の名前、パスワードの変数、kind と use)に合い、
  // アカウント.usages の e2e の名前が アカウント.accounts にある。テストケースの md の ID ごと、前提条件の「だれ:」の呼び名ごとに、アカウント.usages で、
  // 欄 caseName がその呼び名で、欄 caseIds がその ID を持つ行が 1 行だけあるか、「A か B」の呼び名の役割ごとに 1 行ずつある
  // (2 行以上のときは、欄 role を配列の頭からの順に「か」でつないだ字が呼び名と同じ)。「A か B」で役割の 1 つだけの行は違反。
  // e2e の名前と、呼び名と役割と所属の組は、行ごとに違う。役割は呼び名の中の語で、所属は呼び名の中の語か「なし」。
  // needs: アカウント.usages と データ.requiredData が、テストケースの md の前提条件(形に合う行)から作った呼び名ごとの ID と「データ:」の文ごとの ID と同じ。
  // 前提条件が形に合わない行は、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持ち、形に合う行は 1 行以上ある。
  // verified: アカウント.accounts、アカウント.usages、データ.requiredData の欄 status がすべて「できている」で、行ごとに根拠のテスト
  // (題名「<e2e の名前> でログインする」のテストか、群「[準備] <工程>-<ID>」)が合格している。アカウント.usages の同じ e2e の名前の 2 行は、1 本のテストで確かめられないので違反。
  // 呼び名か条件が仮-番号を持ち、欄 notCreated を持つ行(テストケースが利用者かデータを決めていない行)は、作らずに残してよい。
  // use が「使わない」で始まる アカウント.accounts の行と、その e2e の名前の アカウント.usages の行は、ログインの setup を持たないので、状態とログインのテストを求めない。
  // データ.requiredData の、欄 caseIds のすべてが使わないアカウントの ID(unusedIds)の行は状態を求めず、ほかの行もその ID の群は求めない。
  ['アカウント', () => {
    const info = readJson(INFO);
    const { who, data, loose, formed } = needsOf();
    if (formed === 0) fail('テストケースの md に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない');
    const p = tables(read(MATCH)).find((x) => x.head === PROPOSAL);
    const pid = p ? p.cols.indexOf('ID') : -1;
    for (const id of loose) if (!(pid >= 0 && p.rows.some((x) => x[pid] === id))) fail(`${id}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「${PROPOSAL}」にこの ID の行がない`);
    const all = listOf(info, 'アカウント', 'accounts');
    const known = checkAllAccounts(all, info?.categories?.アカウント?.passwordFile?.value);
    // e2e.config.ts が、アカウント.passwordFile と同じパスを読むかを見る(setting-up-e2e-testing の確かめ accounts と同じ)。「ない」でないときは、注記を除いたコードに、
    // その値と同じ字の文字列のリテラルと process.loadEnvFile の呼び出しを 2 つ持つ。「ない」のときは、process.loadEnvFile の呼び出しを .env.local の 1 つだけ持つ。
    const pf = bareValue(info?.categories?.アカウント?.passwordFile?.value);
    if (!fs.existsSync('e2e.config.ts')) fail('e2e.config.ts がない(アカウント.passwordFile と同じパスを読むかを確かめられない)');
    else {
      const conf = blankCode(read('e2e.config.ts'));
      const loads = (conf.match(/\bloadEnvFile\s*\(/g) ?? []).length;
      const literal = [...conf.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].some((m) => m[2] === pf || m[2].replaceAll('\\\\', '\\') === pf);
      if (pf && pf !== 'ない' && (!literal || loads < 2)) fail(`e2e.config.ts が、アカウント.passwordFile のパス「${pf}」を、文字列のリテラルと process.loadEnvFile で読まない(準備のファイルの雛形のとおり、同じパスを書く)`);
      if ((!pf || pf === 'ない') && loads > 1) fail('e2e.config.ts が、アカウント.passwordFile が「ない」なのに、.env.local のほかのファイルを process.loadEnvFile で読む(パスワードのファイルを読む行を消す)');
    }
    const us = listOf(info, 'アカウント', 'usages');
    const need = listOf(info, 'データ', 'requiredData');
    for (const r of us) if (!unmade(r.caseName, r) && !known.has(r.e2eName)) fail(`アカウント.usages ${r.e2eName}: e2e の名前が、${ALL_ACCOUNTS} にない`);
    const idsOf = (r) => (Array.isArray(r.caseIds) ? r.caseIds : []);
    for (const [name, ids] of who) {
      // 「A か B」の「か」は、括弧と鉤括弧の外の「か」だけとする(括弧の中は、呼び名の説明)。
      const plain = name.replace(/[(（「][^)）」]*[)）」]/g, '');
      for (const id of ids) {
        const rows = us.filter((r) => r.caseName === name && idsOf(r).includes(id));
        const roles = rows.map((r) => r.role);
        if (rows.length === 0) fail(`${id}: 呼び名「${name}」で、欄 caseIds にこの ID を持つ アカウント.usages の行が 0 行ある(1 行か、「A か B」の呼び名の役割ごとに 1 行のはず)`);
        else if (rows.length === 1 && roles[0] !== plain && plain.split('か').includes(roles[0])) fail(`${id}: 呼び名「${name}」で、欄 role が「${roles[0]}」の 1 行だけがある(「A か B」の呼び名は、役割を 1 つに選ばず、役割ごとに 1 行を持つ)`);
        else if (rows.length > 1 && (roles.join('か') !== plain || new Set(roles).size !== roles.length)) fail(`${id}: 呼び名「${name}」で、欄 caseIds にこの ID を持つ行が ${rows.length} 行あり、欄 role を「か」でつなぐと「${roles.join('か')}」で、呼び名と違う(1 行か、「A か B」の呼び名の役割ごとに 1 行のはず)`);
      }
    }
    for (const [label, key] of [['e2e の名前', (r) => r.e2eName], ['呼び名と役割と所属の組', (r) => `${r.caseName}、${r.role}、${r.team}`]]) {
      const seen = new Set();
      for (const r of us) { if (seen.has(key(r))) fail(`${label}「${key(r)}」の行が 2 行以上ある`); seen.add(key(r)); }
    }
    // 役割と所属は、前提条件の呼び名が書く語だけから決める。役割は呼び名の中の語で、所属は呼び名の中の語か「なし」。
    for (const r of us) {
      if (!r.role || !String(r.caseName ?? '').includes(r.role)) fail(`呼び名「${r.caseName}」の行の役割「${r.role}」が、呼び名の中の語でない(テストベースやアプリのコードから決めない)`);
      if (r.team !== 'なし' && !(r.team && String(r.caseName ?? '').includes(r.team))) fail(`呼び名「${r.caseName}」の行の所属「${r.team}」が、呼び名の中の語か「なし」でない(テストベースやアプリのコードから決めない)`);
    }
    const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
    const check = (label, rows0, keyName, want, one) => {
      for (const [k, ids] of want) {
        const rows = rows0.filter((r) => r[keyName] === k);
        const got = [...new Set(rows.flatMap(idsOf))].sort();
        const exp = [...ids].sort();
        if (rows.length === 0) fail(`${label}「${k}」の行がない(テストケースの md の ${exp.join('、')} が使う)`);
        else if (one && rows.length > 1) fail(`${label}「${k}」の行が ${rows.length} 行ある(1 行のはず)`);
        else if (!same(got, exp)) fail(`${label}「${k}」の欄 caseIds が ${got.join('、') || '空'} で、テストケースの md から作った ${exp.join('、')} と違う`);
      }
      for (const r of rows0) if (!want.has(r[keyName])) fail(`${label}「${r[keyName]}」は、テストケースの md の前提条件にない`);
    };
    check('呼び名(アカウント.usages)', us, 'caseName', who, false);
    check('要るデータの条件(データ.requiredData)', need, 'name', data, true);
    ['results/setup/report.json', 'results/prep/report.json'].forEach(needResult);
    const rs = results(['results/setup/report.json', 'results/prep/report.json']);
    const title = (x) => (x.titlePath ?? [])[(x.titlePath ?? []).length - 1];
    const EVIDENCE = ['手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める'];
    const login = (e) => rs.some((x) => title(x) === `${e} でログインする` && x.status === 'passed');
    for (const r of all.filter((x) => !off(x))) {
      if (r.status !== DONE) fail(`${ALL_ACCOUNTS} ${r.e2eName}: 状態が「${r.status}」`);
      else if (!login(r.e2eName)) fail(`${ALL_ACCOUNTS} ${r.e2eName}: 状態が「${DONE}」で、合格した「${r.e2eName} でログインする」のテストが report にない`);
    }
    const seen = new Set();
    for (const r of us) {
      if (seen.has(r.e2eName)) fail(`アカウント.usages ${r.e2eName}: e2e の名前が 2 行以上にあり、1 本のテストで 2 行を確かめられない`);
      seen.add(r.e2eName);
      if (r.notCreated !== undefined && !unmade(r.caseName, r)) fail(`アカウント.usages ${r.e2eName}: 欄 notCreated を持ち、呼び名「${r.caseName}」が仮-番号を持たない`);
      if (unmade(r.caseName, r) || all.some((x) => x.e2eName === r.e2eName && off(x))) continue;
      if (r.status !== DONE) fail(`アカウント.usages ${r.e2eName}: 状態が「${r.status}」`);
      else if (!login(r.e2eName)) fail(`アカウント.usages ${r.e2eName}: 状態が「${DONE}」で、合格した「${r.e2eName} でログインする」のテストが report にない`);
    }
    const skip = unusedIds(info);
    for (const r of need) {
      const ids = idsOf(r);
      if (r.notCreated !== undefined && !unmade(r.name, r)) fail(`データ.requiredData ${ids.join('、')}: 欄 notCreated を持ち、条件「${r.name}」が仮-番号を持たない`);
      const live = ids.filter((id) => !skip.has(id));
      if (unmade(r.name, r) || (ids.length > 0 && live.length === 0)) continue;
      if (r.status !== DONE) { fail(`データ.requiredData ${ids.join('、')}: 状態が「${r.status}」`); continue; }
      for (const id of live) {
        const mine = rs.filter((x) => (x.titlePath ?? [])[0] === `[準備] ${stage}-${id}`);
        if (mine.length === 0 || !mine.every((x) => x.status === 'passed') || !mine.some((x) => EVIDENCE.includes(title(x)))) fail(`データ.requiredData ${id}: 状態が「${DONE}」で、群「[準備] ${stage}-${id}」に、すべて合格し「${EVIDENCE.join('」か「')}」を持つテストがない`);
      }
    }
  }],
  // 準備の検査 9: setting-up-e2e-testing の確かめ secrets と passwords と同じ確かめ。値も当たった字も出さず、ファイルの名前と種類の数と、場所の種類と変数の名前だけを出す。
  // secrets: .env.local と、準備情報.json の アカウント.passwordFile が指すパスワードのファイル(「ない」でないとき)の 6 文字以上の値が、元の md のほかの、
  // コードと md と、準備情報.json と 準備情報.html と 準備情報/ の HTML にない(元の md が字のまま書いたパスワードも、元の md から写したファイルにあれば見つける)。
  // 元の md は、実のパスで比べて探す先から外す。
  // 6 文字以上の値が 1 つもないときは、準備情報.json がないか、use が「使う」のアカウントがあるときだけ違反にする。.env.local がないときは、値のないファイルとして扱う。
  // passwords: 同じ変数の名前が 2 つのファイルの両方にない。use が「使う」のアカウントの passwordVar が、どちらかのファイルに空でない値である。
  // パスワードのファイルが、e2e のフォルダを持つ git のリポジトリの下で git の除外にないときは、そのファイルから読む use が「使う」の行(既にある利用者と、
  // 作り方がパスワードはテストケースの値かユーザーが足したの行)があるときだけ違反。E2E_USER_*_PASSWORD の空でない値が、アカウント.accounts の e2eName と role、
  // tests/ の下の *.e2e.ts のテストの題名、準備情報.json のすべての文字の値に、部分の字として含まれない(当たった場所の種類と変数の名前だけを出す)。
  ['秘密の値', () => {
    const local = fs.existsSync('.env.local') ? envPairs(read('.env.local')) : [];
    const info = infoOrNull();
    const file = passwordFilePairs(info);
    sameNames(local, file);
    const accounts = Array.isArray(info?.categories?.アカウント?.accounts) ? info.categories.アカウント.accounts : [];
    const vals = [...new Set([...local, ...file].map(([, v]) => v).filter((v) => v && v.length >= 6))];
    if (vals.length === 0 && (!info || accounts.some((a) => bareValue(a?.use) === '使う'))) fail('.env.local とパスワードのファイルに、6 文字以上の値がない(use が「使う」のアカウントがある)');
    const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
    const given = real(MD);
    const mds = fs.readdirSync('.').filter((n) => n.endsWith('.md'));
    for (const f of walk(['tests', 'prep', 'services', 'tools', 'e2e.config.ts', INFO, '準備情報.html', '準備情報', ...mds]).filter((x) => real(x) !== given)) {
      let s;
      try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const n = vals.filter((v) => s.includes(v)).length;
      if (n > 0) fail(`${f.split(path.sep).join('/')}: 秘密の値が ${n} 種類ある`);
    }
    if (!info) return;
    const filled = new Set([...local, ...file].filter(([, v]) => v !== '').map(([n]) => n));
    const abs = passwordFilePath(info);
    for (const a of accounts) {
      const n = bareValue(a?.passwordVar);
      if (bareValue(a?.use) !== '使う' || !/^[A-Z][A-Z0-9_]*$/.test(n) || filled.has(n)) continue;
      const fix = fromFile(a)
        ? `使う人が、パスワードのファイル ${abs ?? '(アカウント.passwordFile が「ない」)'} にこの変数を置く。置けないときは、step 5-1 で check-password-file.mjs を実行し直して use を決め直す`
        : `step 7-4 で、使う人が write-env-local.mjs のコマンドに e2e の名前 ${a?.e2eName} を入れて実行し、.env.local に乱数の値の行を足す`;
      fail(`変数 ${n}: use が「使う」のアカウント ${a?.e2eName} の変数が、.env.local にもパスワードのファイルにもないか、値が空(${fix})`);
    }
    const repo = abs ? repoTop() : null;
    if (repo) {
      const real = fs.existsSync(abs) ? fs.realpathSync(abs) : abs;
      const rel = path.relative(repo, real);
      const inside = rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
      if (inside && accounts.some((a) => bareValue(a?.use) === '使う' && fromFile(a)) && spawnSync('git', ['-C', repo, 'check-ignore', '-q', real]).status !== 0) fail('パスワードのファイル(準備情報の アカウント.passwordFile)が、e2e のフォルダを持つ git のリポジトリの下にあり、git の除外にない(リポジトリの外に置くか、git の除外に足す)');
    }
    const pws = [...local, ...file].filter(([n, v]) => /^E2E_USER_[A-Za-z0-9_]*_PASSWORD$/.test(n) && v !== '');
    const places = [];
    accounts.forEach((a, i) => {
      if (typeof a?.e2eName === 'string' && a.e2eName) places.push([`準備情報の アカウント.accounts[${i}].e2eName(e2e の名前)`, a.e2eName]);
      if (typeof a?.role === 'string' && a.role) places.push([`準備情報の アカウント.accounts[${i}].role(ロール名)`, a.role]);
    });
    for (const f of walk(['tests']).filter((x) => x.endsWith('.e2e.ts'))) {
      const text = read(f);
      for (const m of text.matchAll(/\b(?:test(?:\.setup|\.describe)?|describe)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) places.push([`${f.split(path.sep).join('/')}:${text.slice(0, m.index).split('\n').length} のテストの題名`, m[2]]);
    }
    (function strings(v, p) {
      if (typeof v === 'string') { if (v) places.push([`準備情報の文字 ${p}`, v]); }
      else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${p}[${i}]`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, `${p}.${k}`);
    })(info, '$');
    // 当たった字は、パスワードを含むので出さず、変数の名前と、当たった場所(準備情報の欄の道筋か、ファイルと行)だけを出す(setting-up-e2e-testing の確かめ passwords と同じ文)。
    const said = new Set();
    for (const [name, val] of pws) {
      for (const [where, text] of places) {
        if (!text.includes(val)) continue;
        const msg = `パスワードの変数 ${name} の値が、${where} に含まれる(当たった字は出さない。その e2e の名前かロール名か題名を変える)`;
        if (!said.has(msg)) { said.add(msg); fail(msg); }
      }
    }
  }],
  // 準備の検査 10: tests/ に、名前が「試し-」で始まるファイルがない。
  ['試しのファイル', () => {
    for (const f of list('tests').filter((n) => n.startsWith('試し-'))) fail(`tests/${f}: 試しのファイルが残っている`);
  }],
  // 準備の検査 11: setting-up-e2e-testing の確かめ urls と同じ確かめ。tests/、prep/、services/、.e2e/try-files/ の中の、node_modules と sessions も含めた
  // コードの拡張子のすべてのファイル(tests/auth.setup.e2e.ts を含む)の、画面を開く呼び出しと読む部品のパスを、準備情報の ログイン.urls の 2 つの URL とともに、checkOpenUrls で確かめる。
  ['URL で開く', () => {
    const t = table(MD, '-');
    const ic = col(t, 'ID');
    const pc = col(t, '前提条件');
    if (ic < 0 || pc < 0) return;
    const files = walk(URL_ROOTS.map((r) => path.join(...r.split('/'))), null)
      .filter((f) => CODE_EXT.test(f))
      .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
    const [sc, rc] = [t.cols.indexOf('手順'), t.cols.indexOf('準備')];
    const cases = t.rows.map((r) => ({ id: r[ic], pre: r[pc] ?? '', steps: r[sc] ?? '', prep: r[rc] ?? '' }));
    checkOpenUrls({ stage, cases, files, login: loginUrlsFrom(readJson(INFO)) }).forEach(fail);
  }],
];

// 準備の検査を順にすべて実行し、準備の検査ごとの終了コードを決める。出力は、終わりにまとめて出す。
const lines = [];
const codes = [];
let reason = '';
for (const [name, gate] of GATES) {
  errors = [];
  let code;
  try { await gate(); code = errors.length > 0 ? 1 : 0; } catch (e) {
    code = 2;
    errors.push(e.message);
    if (!reason) reason = `準備の検査 ${name}: ${e.message}`;
  }
  lines.push(...errors, `準備の検査 ${name}: 終了コード ${code}`);
  codes.push(code);
}
const total = codes.includes(2) ? 2 : codes.includes(1) ? 1 : 0;
if (total === 2) console.log(`呼び出しの誤りか読むファイルがない: ${reason}`);
for (const l of lines) console.log(l);
// 使わないアカウントを使う行は、step 2-4 で未完了にするので、ID と e2e の名前と use の値を出す(パスワードの値は持たない)。
for (const [id, e, use] of unusedRows(infoOrNull())) console.log(`使わないアカウントの行: ${id}: ${e}(${use})`);
process.exit(total);
