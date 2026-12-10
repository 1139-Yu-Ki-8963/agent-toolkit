#!/usr/bin/env node
// 準備の検査で実行する確かめを、確かめの名前ごとに行う(step 9-1)。秘密の値は出さない(secrets は、ファイルの名前と種類の数だけを出す)。
// 使い方: node check-e2e-setup.mjs <e2e のフォルダ> <確かめの名前> [引数...]
// 確かめの名前: table、report、prep、link、undecided、accounts、needs、verified、proposals、urls、counts、secrets、passwords、pins、telemetry、tryfiles、crud、teardown、info。
// accounts、needs、verified、urls、counts、passwords、teardown、info は、引数の準備情報.json(形は build-preparation-info.mjs の SCHEMA)を読む。prep は、任意の 4 つ目の引数の準備情報.json を読む。secrets は、e2e のフォルダの 準備情報.json があれば読む。
// accounts は、アカウント.accounts の行の欄 kind(テスト専用の利用者か既にある利用者)と use(使うか、使わないと理由)と、アカウント.passwordFile(パスワードのファイルの場所)を見る。
// secrets と passwords は、.env.local の値に加えて、アカウント.passwordFile が指すパスワードのファイルの値も探す(値は出さず、当たった場所の種類と変数の名前だけを出す)。
// アカウント.passwordFile は、「ない」か絶対のパス(check-password-file.mjs が出す path)とする。絶対のパスでないときと、ファイルを読めないときは、呼び出しの誤り(終了コード 2)とする。
// accounts と urls は、テストケースの md の引数に - を受け、md なし(土台の実行)の形で確かめる。verified は、工程の引数が「土台」のとき、土台の実行の形で確かめる。
// prep と verified は、アカウント.accounts の use が「使わない」で始まる行の e2e の名前を、アカウント.usages で指す行の caseIds の ID の群を求めない(prep は、準備情報.json を任意の 4 つ目の引数で受ける)。
// 終了コード: 0 は合格、1 は不合格、2 は呼び出しの誤りか、読むファイルがない(counts は、counts.json がないときも 1。proposals は、前の写しがないときも 1)。
import fs from 'node:fs';
import { parseEnv } from 'node:util';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [dir, cmd, ...args] = process.argv.slice(2);
const errors = [];
const fail = (m) => errors.push(m);
const usage = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!dir || !cmd) usage('check-e2e-setup.mjs <e2e のフォルダ> <確かめの名前> [引数...]');
try { process.chdir(dir); } catch { usage(`フォルダがない: ${dir}`); }
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return usage(`読めない: ${p}`); } };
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
  if (!t) usage(`${file} に、見出し「${heading}」の下の表がない`);
  return t;
}
function col(t, name) {
  const c = t.cols.indexOf(name);
  if (c < 0) fail(`列「${name}」がない(見出し「${t.head || '(最初の表)'}」の表)`);
  return c;
}
const values = (t, name) => { const c = col(t, name); return c < 0 ? [] : t.rows.map((r) => r[c]); };
const results = (files) => files.flatMap((f) => JSON.parse(read(f)).run.results.filter((x) => x.selected));
const splitIds = (v) => (v ?? '').split('、').map((s) => s.trim()).filter(Boolean);
const notes = [];

// テストケースの md の前提条件から、呼び名ごとの ID と、「データ:」の文(dataSentences で分けた文。末尾の「。」を除く)ごとの ID を集める。
// 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行だけを使い、形に合わない行の ID は loose に入れる。
function needsOf(md) {
  const t = table(md, '-');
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
// step 4-1 が「データ:」を文ごとに分け、準備情報の データ.requiredData が文ごとに 1 行を持つのと同じ分け方。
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

// ── URL を開く呼び出しの確かめ。3 本目の check-test-files.mjs と check-preparation-gates.mjs に、ここから checkOpenUrls までを同じ形で写す。──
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

// 前提条件の「画面:」の URL をテストケースが決めていない行(startOf の kind が undecided の行)と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが
// 利用者かデータを決めていない行)が、試しのテストのファイルを持たないかを見る。試しのテストは、この行の始まりに届かないので書かず、その行は表「テストケースの修正の提案」だけで扱う。
// 戻り値: 違反の行の配列。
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

// 準備情報.json を読む。JSON でないときは、呼び出しの誤りとして止める(終了コード 2)。
const infoOf = (file) => { try { return JSON.parse(read(file)); } catch { return usage(`${file}: JSON でない`); } };
// 環境変数のファイル(.env.local とパスワードのファイル)の字から、[名前, 値] の配列を返す。check-password-file.mjs と e2e.config.ts(process.loadEnvFile)と同じく、node:util の parseEnv で読む。
const envPairs = (text) => Object.entries(parseEnv(text));
// e2e のフォルダを持つ git のリポジトリの一番上のフォルダの実のパスを返す。git のリポジトリでないときは null。
function repoTop() {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  return r.status === 0 ? fs.realpathSync(r.stdout.trim()) : null;
}
// 準備情報の アカウント.passwordFile の値から、パスワードのファイルの絶対パスを返す。値が空か「ない」のときと、欄がないときは null。
// 値は、check-password-file.mjs が出した絶対のパスとする。絶対のパスでないときは、解く元を決めずに、呼び出しの誤り(終了コード 2)として止める。
function passwordFilePath(info) {
  const p = bare(info?.categories?.アカウント?.passwordFile?.value);
  if (!p || p === 'ない') return null;
  if (!path.isAbsolute(p) && !/^[A-Za-z]:[\\/]/.test(p)) usage('準備情報の アカウント.passwordFile が「ない」でも絶対のパスでもない(check-password-file.mjs が出す path を書く)');
  return p;
}
// 準備情報の アカウント.passwordFile が指すパスワードのファイルの [名前, 値] の配列を返す。値が「ない」のときと、欄がないときは空の配列。
// ファイルがないときは違反にして空の配列を返し、ファイルを読めないときは、呼び出しの誤り(終了コード 2)として止める。値は返すだけで、出さない。
function passwordFilePairs(info) {
  const p = passwordFilePath(info);
  if (!p) return [];
  if (!fs.existsSync(p)) { fail(`パスワードのファイル ${p}(準備情報の アカウント.passwordFile)がない(使う人が置くか、step 5-1 で use を決め直す)`); return []; }
  let text;
  try { text = fs.readFileSync(p, 'utf8'); } catch { return usage(`パスワードのファイル ${p}(準備情報の アカウント.passwordFile)を読めない`); }
  return envPairs(text);
}
// アカウント.accounts の use が「使わない」で始まる行の e2e の名前を、アカウント.usages で指す行の caseIds の ID と、その accounts の行の欄 caseIds(「データ:」か準備か手順で使う ID)の集まりを返す。
// その ID のテストは、ログインできないので保留か未完了になり、prep と verified は、その ID の群を求めない。
function unusedIds(info) {
  const offRows = (info?.categories?.アカウント?.accounts ?? []).filter((r) => bare(r?.use).startsWith('使わない'));
  const off = new Set(offRows.map((r) => r?.e2eName));
  const idsOf = (r) => (Array.isArray(r?.caseIds) ? r.caseIds : []);
  return new Set([...(info?.categories?.アカウント?.usages ?? []).filter((r) => off.has(r?.e2eName)).flatMap(idsOf), ...offRows.flatMap(idsOf)]);
}
// .env.local とパスワードのファイルの両方にある変数の名前を、違反にする(名前だけを出し、値は出さない)。
function sameNames(local, file) {
  const inLocal = new Set(local.map(([n]) => n));
  for (const n of new Set(file.map(([k]) => k))) if (inLocal.has(n)) fail(`変数 ${n} が、.env.local とパスワードのファイル(準備情報の アカウント.passwordFile)の両方にある(1 か所だけに置く)`);
}
// 準備情報のカテゴリー cat の配列の欄 key を返す。配列でないときは違反にし、空の配列を返す。
const listOf = (info, cat, key) => { const v = info?.categories?.[cat]?.[key]; if (Array.isArray(v)) return v; fail(`準備情報.json に、配列 ${cat}.${key} がない`); return []; };
// 行が欄 notCreated(作らない理由)を持ち、key(呼び名か条件)が仮-番号を持つか。テストケースが利用者かデータを決めていない行は、作らずに残してよい。
const unmade = (key, r) => typeof r?.notCreated === 'string' && r.notCreated.trim() !== '' && /仮-\d+/.test(key ?? '');
const DONE = 'できている';
// 値を囲む ` を外した字と、中身が空か「<…>」の山かっこのまま(雛形の字のまま)かを見る関数。
// 雛形の山かっこは、値の全体が「<…>」で、引用符の外の中身が日本語の字(ひらがな、かたかな、漢字。語「か」を含む)を持つものとする。
// HTML のタグ(<html lang="ja">)と型(<T>)のような、引用符の外に日本語の字を持たないコードの字と、閉じるタグ「</」を持つ HTML の要素(<button>ログイン</button>)は、雛形の山かっこと見ない。
const bare = (v) => String(v ?? '').trim().replace(/^`(.*)`$/u, '$1').trim();
const JA_CHAR = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const placeholder = (v) => { const b = bare(v); return /^<.*>$/su.test(b) && !b.includes('</') && JA_CHAR.test(b.slice(1, -1).replace(/"[^"]*"|'[^']*'/gu, '')); };
const unfilled = (v) => bare(v) === '' || placeholder(v);
const ALL_ACCOUNTS = 'アカウント.accounts';
const ALL_KEYS = ['name', 'e2eName', 'kind', 'use', 'role', 'team', 'username', 'passwordVar', 'howCreated', 'howToAdd', 'status'];
// アカウント.accounts の欄 kind の値(build-preparation-info.mjs の ACCOUNT_KINDS と同じ)。
const KIND_NEW = 'テスト専用の利用者';
const KIND_EXISTING = '既にある利用者';
// パスワードを、使う人が置くパスワードのファイルから読む行か。既にある利用者(テストケースの md が字のまま書いたパスワードの持ち主を含む)と、作り方が「ユーザーが足した」で始まる行。
// 突き合わせの元の文で、テストケースの md が字のまま書いたパスワードの字の代わりに書く字。
const PASSWORD_MARK = '<パスワードの字>';
const fromFile = (r) => bare(r?.kind) === KIND_EXISTING || String(r?.howCreated ?? '').startsWith('ユーザーが足した');
// 準備の確かめ-土台の群「[準備] テスト用の DB の操作」が持つ、題名の決まった 5 つのテスト。
const CRUD_GROUP = '[準備] テスト用の DB の操作';
const CRUD_TESTS = ['作成: 極端な値の行を足して読める', '読み取り: 行を読み、数え、表と列の一覧を調べられる', '更新: 行の値を変えて読める', '削除: 目印を持つ行だけを消し、件数が前と同じに戻る', '誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける'];
// 画面の部品.components の欄 name が持つ行の種類。
const PART_KINDS = ['マウスを重ねると出る操作', '確認のダイアログ', '遅れて出る表示', '表示し終わったことの見分け方', '一覧を絞り込む操作'];

// テスト専用の利用者を足す作り方。アカウント.accounts の欄 howCreated は、このどれかで始まる。
const HOW_CREATED = ['e2e の seed で足す', 'サービスが起動のときに', 'テストの中で作る', 'ユーザーが足した'];

// アカウント.accounts の行ごとに、欄がすべて埋まり、e2e の名前が英小文字と数字と - で行ごとに違い、パスワードの変数が e2e の名前から決まる名前かを見る。
// 欄 kind は「テスト専用の利用者」か「既にある利用者」で、欄 use は「使う」か、「使わない: 」のあとに理由を持つ字。
// kind が「テスト専用の利用者」の行は、ユーザー名が e2e- で始まり、作り方が HOW_CREATED のどれかで始まる(テストケースの md が字のまま書いたパスワードの持ち主は、既にある利用者とする)。
// kind が「既にある利用者」の行は、作り方が「既にある」で始まる。パスワードのファイルから読む行(fromFile)で use が「使う」の行は、アカウント.passwordFile の値が「ない」でない。
// 引数: rows は アカウント.accounts、passwordFile は アカウント.passwordFile の値(欄がないときは undefined)。
// 戻り値: アカウント.accounts の e2e の名前の集まり。
function checkAllAccounts(rows, passwordFile) {
  const names = new Set();
  const noFile = passwordFile === undefined || bare(passwordFile) === 'ない';
  const fileWord = passwordFile === undefined ? 'ない' : '「ない」';
  if (rows.length === 0) fail(`${ALL_ACCOUNTS} が 0 行(アプリの役割と所属の組ごとの、テスト用のアカウントをすべて書く)`);
  for (const r of rows) {
    const e = String(r?.e2eName ?? '');
    for (const k of ALL_KEYS) if (unfilled(r?.[k])) fail(`${ALL_ACCOUNTS} ${e || '(e2e の名前が空)'}: 欄 ${k} が空か「<…>」のまま`);
    if (!/^[a-z0-9-]+$/.test(e)) fail(`${ALL_ACCOUNTS} ${e}: e2e の名前が、英小文字と数字と - だけの字でない`);
    if (names.has(e)) fail(`${ALL_ACCOUNTS} ${e}: e2e の名前が 2 行以上にある`);
    names.add(e);
    const want = `E2E_USER_${e.toUpperCase().replaceAll('-', '_')}_PASSWORD`;
    if (bare(r?.passwordVar) !== want) fail(`${ALL_ACCOUNTS} ${e}: パスワードの変数が「${bare(r?.passwordVar)}」で、${want} でない`);
    const kind = bare(r?.kind);
    const use = bare(r?.use);
    if (!unfilled(r?.kind) && ![KIND_NEW, KIND_EXISTING].includes(kind)) fail(`${ALL_ACCOUNTS} ${e}: 欄 kind が「${kind}」で、「${KIND_NEW}」か「${KIND_EXISTING}」でない`);
    if (!unfilled(r?.use) && use !== '使う' && !/^使わない: \S/u.test(use)) fail(`${ALL_ACCOUNTS} ${e}: 欄 use が「${use}」で、「使う」か「使わない: <理由>」(理由が空でない)でない`);
    if (kind === KIND_NEW) {
      if (!/^e2e-/.test(bare(r?.username))) fail(`${ALL_ACCOUNTS} ${e}: kind が「${KIND_NEW}」で、ユーザー名が e2e- で始まらない(テスト専用の利用者のユーザー名の頭に、目印 e2e- を付ける)`);
      if (!HOW_CREATED.some((h) => String(r?.howCreated ?? '').startsWith(h))) fail(`${ALL_ACCOUNTS} ${e}: kind が「${KIND_NEW}」で、作り方が「${HOW_CREATED.join('」「')}」のどれでも始まらない(テスト専用の利用者を足す作り方を書く。テストケースの md が字のまま書いたパスワードの持ち主は、kind を「${KIND_EXISTING}」にする)`);
    } else if (kind === KIND_EXISTING) {
      if (!String(r?.howCreated ?? '').startsWith('既にある')) fail(`${ALL_ACCOUNTS} ${e}: kind が「${KIND_EXISTING}」で、作り方が「既にある」で始まらない`);
    }
    if (use === '使う' && noFile && fromFile(r)) fail(`${ALL_ACCOUNTS} ${e}: パスワードのファイルから読む行(既にある利用者か、作り方がユーザーが足したの行)で use が「使う」なのに、アカウント.passwordFile が${fileWord}(パスワードのファイルが渡されないときは、use を「使わない: <理由>」にする)`);
  }
  if (!noFile && !rows.some((r) => bare(r?.use) === '使う' && fromFile(r))) fail(`アカウント.passwordFile が「${bare(passwordFile)}」なのに、パスワードのファイルから読む use が「使う」の行(既にある利用者と、作り方がユーザーが足したの行)がない(1 人も使わないときは、passwordFile を「ない」にする)`);
  return names;
}

const COMMANDS = {
  // table <md> <見出し> [--allow-empty] [--keys <列> <基準の md> <基準の見出し> <基準の列>] [<列>=<正規表現> ...]
  table() {
    const [file, heading, ...rest] = args;
    if (!file || !heading) usage('table <md> <見出し> ...');
    const t = table(file, heading);
    let allowEmpty = false;
    for (let k = 0; k < rest.length; k++) {
      const a = rest[k];
      if (a === '--allow-empty') {
        allowEmpty = true;
      } else if (a === '--keys') {
        const [name, baseFile, baseHead, baseCol] = rest.slice(k + 1, k + 5);
        k += 4;
        const base = values(table(baseFile, baseHead), baseCol);
        const got = values(t, name);
        for (const v of base) { const n = got.filter((x) => x === v).length; if (n !== 1) fail(`${v}: 行が ${n} 行ある(1 行のはず)`); }
        for (const v of new Set(got)) if (!base.includes(v)) fail(`${v}: 基準の表にない行`);
      } else {
        const m = a.match(/^([^=]+)=([\s\S]*)$/);
        if (!m) usage(`条件の形が違う: ${a}`);
        const c = col(t, m[1]);
        const re = new RegExp(m[2], 'u');
        if (c >= 0) t.rows.forEach((r) => { if (!re.test(r[c] ?? '')) fail(`${r[0]}: 列「${m[1]}」が /${m[2]}/ に合わない`); });
      }
    }
    if (t.rows.length === 0 && !allowEmpty) fail(`見出し「${heading}」の表が 0 行`);
  },
  // report <report.json>...: 選んだテストのすべてが合格し、時々落ちたテストも、止まったテストもない。
  report() {
    if (args.length === 0) usage('report <report.json>...');
    for (const file of args) {
      const r = JSON.parse(read(file)).run;
      const s = r.summary;
      if (r.status !== 'passed') fail(`${file}: run.status が ${r.status}`);
      for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) fail(`${file}: summary.${k} が ${s[k]}`);
      if (s.selected === 0 || s.passed !== s.selected) fail(`${file}: summary.passed が ${s.passed}、selected が ${s.selected}`);
      if ((r.errors ?? []).length > 0) fail(`${file}: run.errors が ${r.errors.length} 件`);
    }
  },
  // prep <テストデータの計画> <工程> <report.json> [準備情報.json]: 作るデータが「なし」でない行ごとに、群「[準備] <工程>-<ID>」のテストが合格。
  // 準備情報.json を渡したときは、使わないアカウントの ID(unusedIds)の行の群を求めない。
  prep() {
    const [plan, stage, report, infoFile] = args;
    if (!plan || !stage || !report) usage('prep <テストデータの計画> <工程> <report.json> [準備情報.json]');
    const skip = infoFile ? unusedIds(infoOf(infoFile)) : new Set();
    const t = table(plan, '-');
    const c = col(t, '作るデータ');
    const rs = results([report]).filter((x) => x.kind === 'test');
    for (const r of t.rows) {
      if (c < 0 || r[c] === 'なし' || skip.has(r[0])) continue;
      const name = `[準備] ${stage}-${r[0]}`;
      const mine = rs.filter((x) => x.titlePath[0] === name);
      if (mine.length === 0) fail(`${r[0]}: 「${name}」のテストがない`);
      for (const x of mine) if (x.status !== 'passed') fail(`${r[0]}: ${x.status}`);
    }
  },
  // link <テストケースの md> <突き合わせ>: つながる前の行が「なし」の行は、つながりが「なし」。ほかの行は「合う」か「合わない」か「割れたまま」。
  // 「合わない」の行は、突き合わせの表「テストケースの修正の提案」に、同じ ID の行を持つ。
  // つながりか不具合の候補が「割れたまま」(判定者を足しても同数のまま)の行は、根拠が「判定が割れたまま」で始まる同じ ID の提案の行を持つ。
  link() {
    const [md, match] = args;
    if (!md || !match) usage('link <テストケースの md> <突き合わせ>');
    const a = table(md, '-');
    const b = table(match, '-');
    const prev = col(a, 'つながる前の行');
    const ln = col(b, 'つながり');
    const bid = col(b, 'ID');
    if (prev < 0 || ln < 0 || bid < 0) return;
    const p = tables(read(match)).find((x) => x.head === 'テストケースの修正の提案');
    const pid = p ? p.cols.indexOf('ID') : -1;
    const pwhy = p ? p.cols.indexOf('根拠') : -1;
    const bug = b.cols.indexOf('不具合の候補');
    const split = (id) => pid >= 0 && pwhy >= 0 && p.rows.some((x) => x[pid] === id && String(x[pwhy] ?? '').startsWith('判定が割れたまま'));
    for (const r of a.rows) {
      const row = b.rows.find((x) => x[bid] === r[0]);
      if (!row) { fail(`${r[0]}: 突き合わせの行がない`); continue; }
      const ok = r[prev] === 'なし' ? row[ln] === 'なし' : /^(合う|合わない|割れたまま)$/.test(row[ln]);
      if (!ok) fail(`${r[0]}: つながる前の行が「${r[prev]}」で、つながりが「${row[ln]}」`);
      if (row[ln] === '合わない' && !(pid >= 0 && p.rows.some((x) => x[pid] === r[0]))) fail(`${r[0]}: つながりが「合わない」で、表「テストケースの修正の提案」にこの ID の行がない`);
      for (const [label, v] of [['つながり', row[ln]], ['不具合の候補', bug >= 0 ? row[bug] : '']]) if (v === '割れたまま' && !split(r[0])) fail(`${r[0]}: ${label}が「割れたまま」で、表「テストケースの修正の提案」に、根拠が「判定が割れたまま」で始まるこの ID の行がない`);
    }
  },
  // undecided <テストケースの md> <突き合わせ>: undecidedRows の確かめ(テストケースが値か画面の URL を決めていない行が、種類「値を決めていない」と、根拠の合う提案の行を持つ)と、
  // 画面の URL を決めていない行が、試しのテストのファイル(tests/ と .e2e/try-files/ の 試し-<ID>.e2e.*)を持たない確かめ。
  undecided() {
    const [md, match] = args;
    if (!md || !match) usage('undecided <テストケースの md> <突き合わせ>');
    const a = table(md, '-');
    const b = table(match, '-');
    if ([['ID', a], ['前提条件', a], ['準備', a], ['手順', a], ['期待結果', a], ['種類', b], ['ID', b]].some(([n, t]) => col(t, n) < 0)) return;
    undecidedRows(a, b, tables(read(match)).find((x) => x.head === 'テストケースの修正の提案')).forEach(fail);
    untriedRows(a).forEach(fail);
  },
  // accounts <テストケースの md か -> <準備情報.json>: テストケースの md の ID ごと、前提条件の「だれ:」の呼び名ごとに、準備情報の アカウント.usages で、
  // 欄 caseName(テストケースでの呼び名)がその呼び名で、欄 caseIds(使う ID)がその ID を持つ行が 1 行だけあるか、「A か B」の呼び名の役割ごとに 1 行ずつある
  // (2 行以上のときは、欄 role を配列の頭からの順に「か」でつないだ字が呼び名と同じ)。「A か B」の呼び名で、役割の 1 つだけの行を持つ形は違反。
  // e2e の名前と、呼び名と役割と所属の組は、行ごとに違う。役割は呼び名の中の語で、所属は呼び名の中の語か「なし」。
  // アカウント.accounts は checkAllAccounts で見て、アカウント.usages の各行の e2e の名前が、その中にあるかを見る。
  // 呼び名が仮-番号を持ち、欄 notCreated を持つ行(テストケースが利用者を決めていない行)は、アプリのアカウントでないので、この確かめから除く。
  // md の引数が - のとき(土台の実行)は、md を読まず、アカウント.accounts と、アカウント.usages の e2e の名前だけを見る(usages は 0 行でよい)。
  // どちらの形でも、e2e.config.ts が、アカウント.passwordFile と同じパスを読むかを見る(「ない」でないときは、注記を除いたコードに、その値と同じ字の文字列のリテラルと
  // process.loadEnvFile の呼び出しを 2 つ持つ。「ない」のときは、process.loadEnvFile の呼び出しを .env.local の 1 つだけ持つ)。
  accounts() {
    const [md, infoFile] = args;
    if (!md || !infoFile) usage('accounts <テストケースの md か -> <準備情報.json>');
    const info = infoOf(infoFile);
    const known = checkAllAccounts(listOf(info, 'アカウント', 'accounts'), info?.categories?.アカウント?.passwordFile?.value);
    const pf = bare(info?.categories?.アカウント?.passwordFile?.value);
    if (!fs.existsSync('e2e.config.ts')) fail('e2e.config.ts がない(アカウント.passwordFile と同じパスを読むかを確かめられない)');
    else {
      const conf = blankCode(read('e2e.config.ts'));
      const loads = (conf.match(/\bloadEnvFile\s*\(/g) ?? []).length;
      const literal = [...conf.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].some((m) => m[2] === pf || m[2].replaceAll('\\\\', '\\') === pf);
      if (pf && pf !== 'ない' && (!literal || loads < 2)) fail(`e2e.config.ts が、アカウント.passwordFile のパス「${pf}」を、文字列のリテラルと process.loadEnvFile で読まない(準備のファイルの雛形のとおり、同じパスを書く)`);
      if ((!pf || pf === 'ない') && loads > 1) fail('e2e.config.ts が、アカウント.passwordFile が「ない」なのに、.env.local のほかのファイルを process.loadEnvFile で読む(パスワードのファイルを読む行を消す)');
    }
    const us = listOf(info, 'アカウント', 'usages');
    for (const r of us) if (!unmade(r.caseName, r) && !known.has(r.e2eName)) fail(`アカウント.usages ${r.e2eName}: e2e の名前が、${ALL_ACCOUNTS} にない`);
    if (md === '-') return;
    const { who } = needsOf(md);
    const idsOf = (r) => (Array.isArray(r.caseIds) ? r.caseIds : []);
    for (const [name, ids] of who) {
      // 「A か B」の「か」は、括弧と鉤括弧の外の「か」だけとする(括弧の中は、呼び名の説明)。
      const bare = name.replace(/[(（「][^)）」]*[)）」]/g, '');
      for (const id of ids) {
        const rows = us.filter((r) => r.caseName === name && idsOf(r).includes(id));
        const roles = rows.map((r) => r.role);
        if (rows.length === 0) fail(`${id}: 呼び名「${name}」で、欄 caseIds にこの ID を持つ アカウント.usages の行が 0 行ある(1 行か、「A か B」の呼び名の役割ごとに 1 行のはず)`);
        else if (rows.length === 1 && roles[0] !== bare && bare.split('か').includes(roles[0])) fail(`${id}: 呼び名「${name}」で、欄 role が「${roles[0]}」の 1 行だけがある(「A か B」の呼び名は、役割を 1 つに選ばず、役割ごとに 1 行を持つ)`);
        else if (rows.length > 1 && (roles.join('か') !== bare || new Set(roles).size !== roles.length)) fail(`${id}: 呼び名「${name}」で、欄 caseIds にこの ID を持つ行が ${rows.length} 行あり、欄 role を「か」でつなぐと「${roles.join('か')}」で、呼び名と違う(1 行か、「A か B」の呼び名の役割ごとに 1 行のはず)`);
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
  },
  // needs <テストケースの md> <準備情報.json> <突き合わせ>: テストケースの md の前提条件(形に合う行)から作った呼び名ごとの ID と、「データ:」の文ごとの ID が、
  // 準備情報の アカウント.usages(caseName が同じ行の caseIds を合わせたもの)と データ.requiredData(name が文と同じ 1 行の caseIds)と同じ。
  // 前提条件が形に合わない行は、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持ち、形に合う行は 1 行以上ある。
  needs() {
    const [md, infoFile, match] = args;
    if (!md || !infoFile || !match) usage('needs <テストケースの md> <準備情報.json> <突き合わせ>');
    const info = infoOf(infoFile);
    const { who, data, loose, formed } = needsOf(md);
    if (formed === 0) fail('テストケースの md に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない');
    const p = tables(read(match)).find((x) => x.head === 'テストケースの修正の提案');
    const pid = p ? p.cols.indexOf('ID') : -1;
    for (const id of loose) if (!(pid >= 0 && p.rows.some((x) => x[pid] === id))) fail(`${id}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「テストケースの修正の提案」にこの ID の行がない`);
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const check = (label, rows0, keyName, want, one) => {
      for (const [k, ids] of want) {
        const rows = rows0.filter((r) => r[keyName] === k);
        const got = [...new Set(rows.flatMap((r) => (Array.isArray(r.caseIds) ? r.caseIds : [])))].sort();
        const exp = [...ids].sort();
        if (rows.length === 0) fail(`${label}「${k}」の行がない(テストケースの md の ${exp.join('、')} が使う)`);
        else if (one && rows.length > 1) fail(`${label}「${k}」の行が ${rows.length} 行ある(1 行のはず)`);
        else if (!same(got, exp)) fail(`${label}「${k}」の欄 caseIds が ${got.join('、') || '空'} で、テストケースの md から作った ${exp.join('、')} と違う`);
      }
      for (const r of rows0) if (!want.has(r[keyName])) fail(`${label}「${r[keyName]}」は、テストケースの md の前提条件にない`);
    };
    check('呼び名(アカウント.usages)', listOf(info, 'アカウント', 'usages'), 'caseName', who, false);
    check('要るデータの条件(データ.requiredData)', listOf(info, 'データ', 'requiredData'), 'name', data, true);
  },
  // verified <準備情報.json> <工程> <setup の report.json> <prep の report.json>: アカウント.accounts、アカウント.usages、データ.requiredData の欄 status が、
  // すべての行で「できている」で、行ごとに根拠のテストが合格している。アカウントの行の根拠は、題名「<e2e の名前> でログインする」のテスト(usages の e2e の名前は行ごとに違う)。
  // 要るデータの行の根拠は、欄 caseIds の ID ごとの群「[準備] <工程>-<ID>」で、群のテストがすべて合格し、題名「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」のテストを持つ。
  // 呼び名か条件が仮-番号を持ち、欄 notCreated を持つ行(テストケースが利用者かデータを決めていない行)は、作らずに残してよい。仮-番号を持たない行の notCreated は違反。
  // 使わないアカウントの ID(unusedIds)の群は求めず、欄 caseIds のすべてがその ID の要るデータの行は、状態も求めない。
  verified() {
    const [infoFile, stage, setup, prepReport] = args;
    if (!infoFile || !stage || !setup || !prepReport) usage('verified <準備情報.json> <工程> <setup の report.json> <prep の report.json>');
    const info = infoOf(infoFile);
    const rs = results([setup, prepReport]);
    const title = (x) => x.titlePath[x.titlePath.length - 1];
    const EVIDENCE = ['手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める'];
    const login = (e) => rs.some((x) => title(x) === `${e} でログインする` && x.status === 'passed');
    for (const r of listOf(info, 'アカウント', 'accounts').filter((x) => !String(x.use ?? '').startsWith('使わない'))) {
      if (r.status !== DONE) fail(`${ALL_ACCOUNTS} ${r.e2eName}: 状態が「${r.status}」`);
      else if (!login(r.e2eName)) fail(`${ALL_ACCOUNTS} ${r.e2eName}: 状態が「${DONE}」で、合格した「${r.e2eName} でログインする」のテストが report にない`);
    }
    const seen = new Set();
    for (const r of listOf(info, 'アカウント', 'usages')) {
      if (seen.has(r.e2eName)) fail(`アカウント.usages ${r.e2eName}: e2e の名前が 2 行以上にあり、1 本のテストで 2 行を確かめられない`);
      seen.add(r.e2eName);
      if (r.notCreated !== undefined && !unmade(r.caseName, r)) fail(`アカウント.usages ${r.e2eName}: 欄 notCreated を持ち、呼び名「${r.caseName}」が仮-番号を持たない`);
      if (unmade(r.caseName, r) || listOf(info, 'アカウント', 'accounts').some((x) => x.e2eName === r.e2eName && String(x.use ?? '').startsWith('使わない'))) continue;
      if (r.status !== DONE) fail(`アカウント.usages ${r.e2eName}: 状態が「${r.status}」`);
      else if (!login(r.e2eName)) fail(`アカウント.usages ${r.e2eName}: 状態が「${DONE}」で、合格した「${r.e2eName} でログインする」のテストが report にない`);
    }
    const skip = unusedIds(info);
    for (const r of listOf(info, 'データ', 'requiredData')) {
      const ids = Array.isArray(r.caseIds) ? r.caseIds : [];
      if (r.notCreated !== undefined && !unmade(r.name, r)) fail(`データ.requiredData ${ids.join('、')}: 欄 notCreated を持ち、条件「${r.name}」が仮-番号を持たない`);
      const live = ids.filter((id) => !skip.has(id));
      if (unmade(r.name, r) || (ids.length > 0 && live.length === 0)) continue;
      if (r.status !== DONE) { fail(`データ.requiredData ${ids.join('、')}: 状態が「${r.status}」`); continue; }
      for (const id of live) {
        const mine = rs.filter((x) => x.titlePath[0] === `[準備] ${stage}-${id}`);
        if (mine.length === 0 || !mine.every((x) => x.status === 'passed') || !mine.some((x) => EVIDENCE.includes(title(x)))) fail(`データ.requiredData ${id}: 状態が「${DONE}」で、群「[準備] ${stage}-${id}」に、すべて合格し「${EVIDENCE.join('」か「')}」を持つテストがない`);
      }
    }
  },
  // proposals <突き合わせ> <前の突き合わせの写し>: 表「テストケースの修正の提案」の列「承認」が、空か、前の写しの同じ ID、元の文、直す案の行と同じ「する」か「しない」である。
  // 前の写しで承認を持つ行は、今の表に同じ 3 つの組と同じ承認の行を持つ。同じ ID の行の元の文か直す案が変わったときは、違反にせず「承認が外れた提案」として出す。
  // 前の写しがないときと、前の写しが見出し「テストケースの修正の提案」の表を持たないときは、違反とする(step 8-10 は、突き合わせがまだないときも、見出しと列の行だけの前の写しを作る)。
  // 前の写しで直す案が <決める値: …> を持たない行と、ID と元の文が同じ今の行が、直す案に <決める値: …> を持つときは、人の直す案を消したので違反とする。
  // 元の文が、テストケースの md の同じ ID の行にない提案(人が designing-black-box-test-cases で元の md を直したか、行を消した提案)を「元の md で片づいた提案」と呼ぶ。
  // 前の写しで承認を持つ行が、元の md で片づいた提案なら、今の表から消えてよく、違反にせず「元の md で片づいた提案」として出す。
  // 今の表で承認を持つ行が、元の md で片づいた提案なら、違反とする(承認が「する」の行が残ると、automating-e2e-test-execution が step 2-3 で中止し続ける)。
  proposals() {
    const [match, prev, md] = args;
    if (!match || !prev || !md) usage('proposals <突き合わせ> <前の突き合わせの写し> <テストケースの md>');
    const H = 'テストケースの修正の提案';
    const KEY = ['ID', '元の文', '直す案'];
    const t = table(match, H);
    const ac = col(t, '承認');
    if (ac < 0 || KEY.map((n) => col(t, n)).some((c) => c < 0)) return;
    const key = (tb, r) => KEY.map((n) => r[tb.cols.indexOf(n)] ?? '').join('\u0000');
    const idOf = (tb, r) => r[tb.cols.indexOf('ID')];
    const mt = table(md, '-');
    const mi = mt.cols.indexOf('ID');
    // 元の文の字「<パスワードの字>」は、テストケースの md が字のまま書いたパスワードを写さずに置き換えた字で、md と比べるときは、空でない字の並び(空白を含む)に当たるものとする。
    const inMd = (text, from) => new RegExp(from.split(PASSWORD_MARK).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?'), 'u').test(text);
    const settled = (tb, r) => { const row = mi < 0 ? undefined : mt.rows.find((x) => x[mi] === idOf(tb, r)); return !row || !inMd(row.join(' | '), r[tb.cols.indexOf('元の文')] ?? ''); };
    for (const r of t.rows) if ((r[ac] ?? '') !== '' && settled(t, r)) fail(`${idOf(t, r)}: 承認が「${r[ac]}」で、元の文が ${md} の同じ ID の行にない(元の md で片づいた提案は、今の突き合わせから消す)`);
    if (!fs.existsSync(prev)) { fail(`${prev}: 前の突き合わせの写しがない(step 8-10 が、cp か、見出しと列の行だけで作る)`); return; }
    const p = tables(read(prev)).find((x) => x.head === H);
    if (!p || ![...KEY, '承認'].every((n) => p.cols.includes(n))) { fail(`${prev}: 見出し「${H}」の下に、列 ID、元の文、直す案、承認の表がない`); return; }
    const pa = p.cols.indexOf('承認');
    const PH = '<決める値:';
    const fromOf = (tb, r) => r[tb.cols.indexOf('元の文')] ?? '';
    const toOf = (tb, r) => r[tb.cols.indexOf('直す案')] ?? '';
    // 人が <決める値: …> を書き直した直す案は、元の文が同じなら、実行し直しても人の直す案のまま残す。
    const edited = p.rows.filter((x) => !toOf(p, x).includes(PH));
    for (const r of t.rows) {
      const x = toOf(t, r).includes(PH) && edited.find((y) => idOf(p, y) === idOf(t, r) && fromOf(p, y) === fromOf(t, r));
      if (x) fail(`${idOf(t, r)}: 前の突き合わせで人が書き直した直す案「${toOf(p, x)}」を、${PH} …> に戻している(元の文が同じ行は、人の直す案と承認を残す)`);
    }
    for (const r of t.rows) {
      const v = r[ac] ?? '';
      if (v === '') continue;
      const before = p.rows.find((x) => key(p, x) === key(t, r));
      if (!/^(する|しない)$/.test(v)) fail(`${idOf(t, r)}: 承認が「${v}」で、「する」か「しない」か空でない`);
      else if (!before) fail(`${idOf(t, r)}: 承認が「${v}」で、前の突き合わせに ID、元の文、直す案が同じ行がない(このスキルが足す行の承認は空にする)`);
      else if ((before[pa] ?? '') !== v) fail(`${idOf(t, r)}: 承認が「${v}」で、前の突き合わせの同じ行の承認「${before[pa] ?? ''}」と違う`);
    }
    for (const x of p.rows) {
      const v = x[pa] ?? '';
      if (v === '') continue;
      const now = t.rows.find((r) => key(t, r) === key(p, x));
      if (now && (now[ac] ?? '') === v) continue;
      if (!now && settled(p, x)) { notes.push(`元の md で片づいた提案: ${idOf(p, x)}(前の承認「${v}」。元の文が元の md の同じ ID の行にない)`); continue; }
      if (!now && t.rows.some((r) => idOf(t, r) === idOf(p, x))) { notes.push(`承認が外れた提案: ${idOf(p, x)}(前の承認「${v}」。元の文か直す案が変わった)`); continue; }
      fail(`${idOf(p, x)}: 前の突き合わせの承認「${v}」の行が、${now ? '承認を空か別の値にして' : '消されて'}、今の突き合わせに残っていない`);
    }
  },
  // urls <テストケースの md か -> <準備情報.json>: tests/、prep/、services/、.e2e/try-files/ の中の、コードの拡張子のすべてのファイル(tests/auth.setup.e2e.ts を含む)を、
  // 準備情報の ログイン.urls の 2 つの URL とともに、checkOpenUrls で確かめる。
  // md の引数が - のとき(土台の実行)は、テストケースの行がないものとして確かめる(auth.setup は準備情報の 2 つの URL だけを開き、ほかのファイルは URL を開かない)。
  urls() {
    const [md, infoFile] = args;
    if (!md || !infoFile) usage('urls <テストケースの md か -> <準備情報.json>');
    const login = loginUrlsFrom(infoOf(infoFile));
    const files = walk(URL_ROOTS.map((r) => path.join(...r.split('/'))), null)
      .filter((f) => CODE_EXT.test(f))
      .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
    if (md === '-') { checkOpenUrls({ stage: '土台', cases: [], files, login }).forEach(fail); return; }
    const stage = read(md).split('\n')[0].match(/^#\s+(.+)のテストケース\s*$/)?.[1];
    if (!stage) usage(`テストケースの md の 1 行目が「# <工程>のテストケース」でない: ${md}`);
    const t = table(md, '-');
    const ic = col(t, 'ID');
    const pc = col(t, '前提条件');
    if (ic < 0 || pc < 0) return;
    const [sc, rc] = [t.cols.indexOf('手順'), t.cols.indexOf('準備')];
    const cases = t.rows.map((r) => ({ id: r[ic], pre: r[pc] ?? '', steps: r[sc] ?? '', prep: r[rc] ?? '' }));
    checkOpenUrls({ stage, cases, files, login }).forEach(fail);
  },
  // counts <counts.json> <report.json> <準備情報.json>: checkCounts の確かめ(件数が前とあとで同じで、表の一覧が DB のカタログから取ったもので、
  // 消した行が準備情報の データ.cleanupRows の表の行)。counts.json がないときも不合格にする。
  async counts() {
    const [file, report, infoFile] = args;
    if (!file || !report || !infoFile) usage('counts <counts.json> <report.json> <準備情報.json>');
    (await checkCounts(file, report, infoFile)).forEach(fail);
  },
  // secrets [<テストケースの md>]: .env.local と、準備情報.json の アカウント.passwordFile が指すパスワードのファイル(「ない」でないとき)の 6 文字以上の値を、
  // コードと md と、準備情報.json と 準備情報.html(前の流しの 準備情報/ の HTML も)から探す。テストケースの md の中にある値(人が承認したテストケースが字のまま書いたパスワード)も探し、
  // 突き合わせや tests/ に写っていれば見つける。テストケースの md を渡したときは、そのファイルだけを探す先から外す。同じ変数の名前が .env.local とパスワードのファイルの両方にあるときも違反にする。
  secrets() {
    const [md] = args;
    const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
    const skip = md ? real(md) : null;
    const local = fs.existsSync('.env.local') ? envPairs(read('.env.local')) : [];
    let info = null;
    try { info = JSON.parse(fs.readFileSync('準備情報.json', 'utf8')); } catch { info = null; }
    const file = passwordFilePairs(info);
    sameNames(local, file);
    const vals = [...new Set([...local, ...file].map(([, val]) => val).filter((v) => v && v.length >= 6))];
    if (vals.length === 0 && (!info || (info?.categories?.アカウント?.accounts ?? []).some((a) => bare(a?.use) === '使う'))) fail('.env.local とパスワードのファイルに、6 文字以上の値がない(use が「使う」のアカウントがある)');
    const mds = fs.readdirSync('.').filter((n) => n.endsWith('.md'));
    for (const f of walk(['tests', 'prep', 'services', 'tools', 'e2e.config.ts', '準備情報.json', '準備情報.html', '準備情報', ...mds])) {
      if (skip && real(f) === skip) continue;
      let s;
      try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const n = vals.filter((v) => s.includes(v)).length;
      if (n > 0) fail(`${f}: 秘密の値が ${n} 種類ある`);
    }
  },
  // passwords <準備情報.json>: .env.local と、準備情報の アカウント.passwordFile が指すパスワードのファイル(「ない」でないとき)の E2E_USER_*_PASSWORD の値(空でないもの)が、
  // 準備情報の アカウント.accounts の e2eName と role、tests/ の下の *.e2e.ts のテストの題名(test(、test.setup(、describe( の最初の文字列)、準備情報のすべての文字の値のどれかに、
  // 部分の字として含まれるときに、変数の名前と、当たった場所(準備情報の欄の道筋か、ファイルと行)だけを出して不合格にする。当たった字は、パスワードを含むので出さない。
  // 同じ変数の名前が .env.local とパスワードのファイルの両方にあるときも、名前だけを出して不合格にする。.env.local がないときは、値のないファイルとして扱う(テスト専用の利用者を作らないアプリのため)。
  // use が「使う」の アカウント.accounts の行の passwordVar が、.env.local にもパスワードのファイルにもないか値が空のときも、変数の名前と、行の種類に合う直し方だけを出して不合格にする。
  // パスワードのファイルが、e2e のフォルダを持つ git のリポジトリの下にあり、git check-ignore -q が 0 でないとき(git の除外にないとき)は、そのファイルから読む use が「使う」の行(fromFile)があるときだけ不合格にする。
  passwords() {
    const [infoFile] = args;
    if (!infoFile) usage('passwords <準備情報.json>');
    const info = infoOf(infoFile);
    const local = fs.existsSync('.env.local') ? envPairs(read('.env.local')) : [];
    const file = passwordFilePairs(info);
    sameNames(local, file);
    const filled = new Set([...local, ...file].filter(([, val]) => val !== '').map(([name]) => name));
    const abs = passwordFilePath(info);
    for (const a of info?.categories?.アカウント?.accounts ?? []) {
      const n = bare(a?.passwordVar);
      if (bare(a?.use) !== '使う' || !/^[A-Z][A-Z0-9_]*$/.test(n) || filled.has(n)) continue;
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
      if (inside && (info?.categories?.アカウント?.accounts ?? []).some((a) => bare(a?.use) === '使う' && fromFile(a)) && spawnSync('git', ['-C', repo, 'check-ignore', '-q', real]).status !== 0) fail('パスワードのファイル(準備情報の アカウント.passwordFile)が、e2e のフォルダを持つ git のリポジトリの下にあり、git の除外にない(リポジトリの外に置くか、git の除外に足す)');
    }
    const pws = [...local, ...file].filter(([name, val]) => /^E2E_USER_[A-Za-z0-9_]*_PASSWORD$/.test(name) && val !== '');
    const places = [];
    (info?.categories?.アカウント?.accounts ?? []).forEach((a, i) => {
      if (typeof a?.e2eName === 'string' && a.e2eName) places.push([`準備情報の アカウント.accounts[${i}].e2eName(e2e の名前)`, a.e2eName]);
      if (typeof a?.role === 'string' && a.role) places.push([`準備情報の アカウント.accounts[${i}].role(ロール名)`, a.role]);
    });
    for (const f of walk(['tests']).filter((x) => x.endsWith('.e2e.ts'))) {
      const text = fs.readFileSync(f, 'utf8');
      for (const m of text.matchAll(/\b(?:test(?:\.setup|\.describe)?|describe)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) places.push([`${f}:${text.slice(0, m.index).split('\n').length} のテストの題名`, m[2]]);
    }
    (function strings(v, p) {
      if (typeof v === 'string') { if (v) places.push([`準備情報の文字 ${p}`, v]); }
      else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${p}[${i}]`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, `${p}.${k}`);
    })(info, '$');
    const seen = new Set();
    for (const [name, val] of pws) {
      for (const [where, text] of places) {
        if (!text.includes(val)) continue;
        const msg = `パスワードの変数 ${name} の値が、${where} に含まれる(当たった字は出さない。その e2e の名前かロール名か題名を変える)`;
        if (!seen.has(msg)) { seen.add(msg); fail(msg); }
      }
    }
  },
  // pins: 版が固定の形で、lockfile と同じで、.npmrc が 2 つの設定を持つ。
  // node_modules が、環境に既に入っている e2e の node_modules へのリンクのとき(step 7-2 の、既に入っている e2e を使う形)は、package-lock.json を求めず、
  // リンク先の node_modules/<名前>/package.json の版が、package.json の版と同じかを見る(package-lock.json があるときは、それとも比べる)。
  pins() {
    const p = JSON.parse(read('package.json'));
    const deps = { ...p.dependencies, ...p.devDependencies };
    let linked = false;
    try { linked = fs.lstatSync('node_modules').isSymbolicLink(); } catch { linked = false; }
    const lock = linked && !fs.existsSync('package-lock.json') ? null : JSON.parse(read('package-lock.json'));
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
  },
  // telemetry: 保存した利用データの送信の設定が止めた状態で、e2e の telemetry の出力が Status: disabled を持つ。
  telemetry() {
    const j = JSON.parse(read('.config/e2e/telemetry.json'));
    if (j.enabled !== false) fail('.config/e2e/telemetry.json の enabled が false でない');
    const r = spawnSync(process.execPath, ['tools/run-e2e.mjs', 'telemetry'], { encoding: 'utf8' });
    if (r.status !== 0 || !/Status: disabled/.test(r.stdout ?? '')) fail('e2e の telemetry の出力が「Status: disabled」を持たない');
  },
  // tryfiles: tests/ に、名前が「試し-」で始まるファイルがない。
  tryfiles() {
    const left = (fs.existsSync('tests') ? fs.readdirSync('tests') : []).filter((f) => f.startsWith('試し-'));
    for (const f of left) fail(`tests/${f}: 試しのファイルが残っている`);
  },
  // crud <report.json>: 群「[準備] テスト用の DB の操作」が、題名の決まった 5 つのテストを持ち、群のテストがすべて合格している。
  crud() {
    const [report] = args;
    if (!report) usage('crud <report.json>');
    const mine = results([report]).filter((x) => x.kind === 'test' && x.titlePath[0] === CRUD_GROUP);
    for (const t of CRUD_TESTS) if (!mine.some((x) => x.titlePath[x.titlePath.length - 1] === t)) fail(`群「${CRUD_GROUP}」に、テスト「${t}」がない`);
    for (const x of mine) if (x.status !== 'passed') fail(`${x.titlePath.join(' > ')}: ${x.status}`);
  },
  // teardown <準備情報.json>: prep/data.ts が removeTestUsers を持ち、services/ のコードが、終わりの件数(after)を書いたあとでそれを呼ぶ。
  // prep/data.ts の配列 KEEP_USERS(removeTestUsers が消さない利用者)の字の中に、アカウント.accounts の kind が「既にある利用者」の行と、作り方が「ユーザーが足した」で始まる行のユーザー名がある(ユーザー名が「テストケースが決めていない: <仮-番号>」の行は、e2e- で始まらず消されないので、求めない)。
  // 環境.shape.shape が「実行のたびに立てて止める」のときは、テスト用の DB を消す。sqlite は、試しを実行したあとに DB のファイル(データ.db.command)が残っていず、
  // 表の写し(データ.counting.dbFile)を持つ。ほかの DB は、services/ のコードが、ボリュームごと消すコマンド(down -v か --volumes か volume rm か supabase stop … --no-backup)を持つ。
  teardown() {
    const [file] = args;
    if (!file) usage('teardown <準備情報.json>');
    const c = infoOf(file).categories ?? {};
    const prep = fs.existsSync('prep/data.ts') ? blankCode(read('prep/data.ts')) : '';
    if (!/export\s+async\s+function\s+removeTestUsers\s*\(/.test(prep)) fail('prep/data.ts: 目印の利用者(ユーザー名の頭が e2e-)を消す関数 removeTestUsers がない');
    const keepSrc = prep.match(/export\s+const\s+KEEP_USERS\b[^=]*=\s*\[([^\]]*)\]/);
    const keep = keepSrc ? [...keepSrc[1].matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2]) : [];
    if (!keepSrc) fail('prep/data.ts: removeTestUsers が消さない利用者の配列 KEEP_USERS(export const KEEP_USERS = [...])がない');
    for (const a of c.アカウント?.accounts ?? []) {
      const kept = fromFile(a) && !bare(a?.username).startsWith('テストケースが決めていない');
      if (kept && !keep.includes(bare(a?.username))) fail(`prep/data.ts: ${ALL_ACCOUNTS} ${a?.e2eName} のユーザー名「${bare(a?.username)}」が、KEEP_USERS にない(既にある利用者とユーザーが足した利用者は、removeTestUsers で消さない)`);
    }
    const svc = walk(['services']).filter((f) => CODE_EXT.test(f)).map((f) => [f, blankCode(read(f))]);
    const calls = svc.filter(([, s]) => /removeTestUsers\s*\(/.test(s));
    if (calls.length === 0) fail('services/: removeTestUsers を呼ぶサービスがない(止まるときに、テスト専用の利用者を消す)');
    for (const [f, s] of calls) if (s.lastIndexOf('removeTestUsers(') < s.lastIndexOf('after')) fail(`${f}: removeTestUsers を、終わりの件数(after)を書く前に呼んでいる(件数の確かめの前と後がずれる)`);
    if (c.環境?.shape?.shape?.value !== '実行のたびに立てて止める') return;
    const kind = c.データ?.db?.kind?.value;
    if (kind === 'sqlite') {
      const live = String(c.データ?.db?.command?.value ?? '').trim();
      const copy = String(c.データ?.counting?.dbFile?.value ?? '').trim();
      if (live && fs.existsSync(live)) fail(`${live}: テスト用の DB のファイルが、止めたあとに残っている(サービスは、表の写しを作ってから消す)`);
      if (!copy || copy === 'なし' || copy === live) fail(`${file}: データ.counting.dbFile が、表の写し(例: logs/counts-db.sqlite)を指していない`);
      return;
    }
    const all = svc.map(([, s]) => s).join('\n');
    if (!/\bdown\b[\s\S]{0,80}?(['"\s]-v\b|--volumes)|volume['"]?\s*,\s*['"]rm\b|volume rm\b|\bsupabase\b[\s\S]{0,40}?\bstop\b[\s\S]{0,80}?--no-backup\b/.test(all)) fail('services/: 止めるときに、テスト用の DB をボリュームごと消すコマンド(down -v か --volumes か volume rm か supabase stop … --no-backup)がない');
  },
  // info <準備情報.json>: 準備情報が build-preparation-info.mjs の SCHEMA の形(16 のカテゴリー、欄、状態の 3 つの値、根拠、題名)に合い、
  // アカウント.accounts が 1 行以上あり、画面の部品.components の name が PART_KINDS の 5 つを持ち、画面の言語が BCP 47 の語で、configSpec がその locale を持ち、
  // データ.db の checkColumn が「<表>: <文字の列>」の形で、marker が E2E- で始まり、どの文字列の値も「<…>」の雛形の字のままでない。
  async info() {
    const [file] = args;
    if (!file) usage('info <準備情報.json>');
    const data = infoOf(file);
    const { validate } = await import(new URL('./build-preparation-info.mjs', import.meta.url).href);
    const errs = validate(data);
    errs.forEach((e) => fail(`${file}: ${e}`));
    if (errs.length > 0) return;
    const c = data.categories;
    if (c.アカウント.accounts.length === 0) fail(`${ALL_ACCOUNTS} が 0 行(アプリの役割と所属の組ごとの、テスト用のアカウントをすべて書く)`);
    for (const k of PART_KINDS) if (!c.画面の部品.components.some((r) => r.name.includes(k))) fail(`画面の部品.components に、name が「${k}」を持つ行がない`);
    const lang = c.画面.language.locale.value;
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lang)) fail(`画面.language.locale が「${lang}」で、ja-JP のような BCP 47 の語でない`);
    else if (!c.画面.language.configSpec.value.includes(`locale: '${lang}'`)) fail(`画面.language.configSpec が、locale: '${lang}' を持たない`);
    const use = c.データ.db.checkColumn.value;
    if (!/^[^:\s][^:]*:\s*\S/u.test(use)) fail(`データ.db.checkColumn が「${use}」で、「<表>: <文字の列>」の形でない`);
    const mark = c.データ.db.marker.value;
    if (!mark.startsWith('E2E-')) fail(`データ.db.marker が「${mark}」で、E2E- で始まらない`);
    (function walkValue(v, p) {
      if (typeof v === 'string') { if (placeholder(v)) fail(`${p}: 中身が「<…>」のまま`); }
      else if (Array.isArray(v)) v.forEach((x, i) => walkValue(x, `${p}[${i}]`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walkValue(x, `${p}.${k}`);
    })(data, '$');
  },
};

if (!COMMANDS[cmd]) usage(`確かめの名前は ${Object.keys(COMMANDS).join('、')} のどれか`);
await COMMANDS[cmd]();
for (const e of errors) console.log(e);
for (const n of notes) console.log(n);
console.log(errors.length > 0 ? `問題あり: ${cmd} ${errors.length} 件` : `問題なし: ${cmd}`);
process.exit(errors.length > 0 ? 1 : 0);
