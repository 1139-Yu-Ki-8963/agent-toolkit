#!/usr/bin/env node
// 準備の検査で実行する確かめを、確かめの名前ごとに行う(step 9-1)。秘密の値は出さない(secrets は、ファイルの名前と種類の数だけを出す)。
// 使い方: node check-e2e-setup.mjs <e2e のフォルダ> <確かめの名前> [引数...]
// 確かめの名前: table、report、prep、link、undecided、accounts、needs、verified、proposals、urls、counts、secrets、pins、telemetry、tryfiles、crud、guide。
// accounts と urls は、テストケースの md の引数に - を受け、md なし(土台の実行)の形で確かめる。verified は、工程の引数が「土台」のとき、土台の実行の形で確かめる。
// 終了コード: 0 は合格、1 は不合格、2 は呼び出しの誤りか、読むファイルがない(counts は、counts.json がないときも 1。proposals は、前の写しがないときも 1)。
import fs from 'node:fs';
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

// テストケースの md の前提条件から、呼び名ごとの ID と、「データ:」の文(末尾の「。」を除く)ごとの ID を集める。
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
    const d = pre.match(/データ: (.+)。\s*$/)[1].trim();
    if (d !== 'なし') add(data, d, r[ic]);
  }
  return { who, data, loose, formed };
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

// 手引きの節「ログインの仕方」の行「- ログインの画面の URL: 」と「- ログインのあとの最初の画面の URL: 」の値を返す。
// 戻り値: { login, home }。行がないときは undefined、値が「なし」のときは null。値を囲む ` は外す。
function loginUrlsFrom(guide) {
  const sec = guide.split(/^## /m).find((x) => x.startsWith('ログインの仕方')) ?? '';
  const get = (label) => { const v = sec.match(new RegExp(`^- ${label}: (.+)$`, 'm'))?.[1]?.trim().replace(/^`(.*)`$/, '$1'); return v === undefined ? undefined : v === 'なし' ? null : v; };
  return { login: get('ログインの画面の URL'), home: get('ログインのあとの最初の画面の URL') };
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
// tests/auth.setup.e2e.ts は、手引きのログインの画面と、ログインのあとの最初の画面だけを開いてよい。ほかの呼び出しは、すべて違反。違反は、ファイルの 1 行に 1 つだけ出す。
// 読む部品のパスは、相対のパス(roots の中のファイルで、テストのファイルでないもの)と、PACKAGES のパッケージだけを許す(e2e のフォルダの直下は、型だけの import で読む)。
// 戻り値: 違反の行(「<ファイル>:<行>: <URL かリテラルでない引数の字>(<開いてよい URL>)」、読む部品の行、手引きの行の抜け)の配列。
function checkOpenUrls({ stage, cases, files, login, roots = URL_ROOTS }) {
  const urls = startUrls(cases);
  const out = [];
  for (const [k, v] of [['ログインの画面の URL', login.login], ['ログインのあとの最初の画面の URL', login.home]]) if (v === undefined) out.push(`手引きの節「ログインの仕方」に、行「- ${k}: 」がない`);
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
// 引数: file は counts.json、report は試しを全件実行したときの report.json、guide は手引きのパス(どれも e2e のフォルダからのパス)。
// startedAt が report.json の実行(run.startedAt から report.json を書いた時刻まで)の中の時刻で、tables(DB のカタログから取った表の一覧)が 1 つ以上あり、
// before と after の表の集まりが tables と同じで、件数が 0 以上の整数で、表ごとに同じ。手引きの節「データの作り方」の行「- DB のファイル: 」がファイルを指すときは、
// そのファイルの表の一覧を node:sqlite で読み、tables と比べる。行「- 表の一覧を取る問い合わせ: 」の文が、counts.json の listQuery と同じで、prep/ か services/ の
// コードの中にあり、tables の表の名前を引用符で囲んで持たない。行「- 数える前に消す行: 」が、「なし」の 1 行か、表ごとの「<表>: <行の条件>」の行で、その表が
// tables にあり、counts.json の removed(removeLoginRows の戻り値。表ごとの消した行の数)の表が、その行の表で、数が 0 以上の整数である。counts.json がないときも違反にする。
// 戻り値: 違反の行の配列。
async function checkCounts(file, report, guide) {
  const out = [];
  const fail = (m) => out.push(m);
  const g = read(guide).split(/^## /m).find((x) => x.startsWith('データの作り方')) ?? '';
  const items = (label) => [...g.matchAll(new RegExp(`^- ${label}: (.+)$`, 'gm'))].map((m) => m[1].trim().replace(/^`(.*)`$/, '$1'));
  const [query] = items('表の一覧を取る問い合わせ');
  const [dbFile] = items('DB のファイル');
  const removes = items('数える前に消す行');
  for (const [label, ok] of [['表の一覧を取る問い合わせ', query], ['DB のファイル', dbFile], ['数える前に消す行', removes.length > 0]]) if (!ok) fail(`${guide}: 節「データの作り方」に、行「- ${label}: 」がない`);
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
    if (j.listQuery !== query) fail(`${file}: listQuery「${j.listQuery ?? ''}」が、手引きの「表の一覧を取る問い合わせ」と違う(サービスが listTables の問い合わせの文を書く)`);
    for (const k of tb) if (query.includes(`'${k}'`) || query.includes(`"${k}"`)) fail(`${k}: 手引きの「表の一覧を取る問い合わせ」が、表の名前を書き並べている(DB のカタログに問い合わせる)`);
    const code = walk(['prep', 'services']).filter((f) => CODE_EXT.test(f)).map((f) => read(f));
    if (!code.some((x) => x.includes(query))) fail(`手引きの「表の一覧を取る問い合わせ」が、prep/ と services/ のコードの中にない(listTables が、この文で問い合わせる)`);
  }
  if (dbFile && dbFile !== 'なし') {
    if (!fs.existsSync(dbFile)) fail(`${dbFile}: 手引きの「DB のファイル」がない(サービスは、止めるときにファイルの DB を消さない)`);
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
  if (removes.length > 0) {
    const conds = removes[0] === 'なし' && removes.length === 1 ? [] : removes.map((x) => x.match(/^([^:]+?)\s*:\s*(\S.*)$/));
    if (conds.some((m) => !m)) fail(`${guide}: 行「- 数える前に消す行: 」が、「なし」の 1 行か、「<表>: <行の条件>」の形でない`);
    const condTables = conds.filter(Boolean).map((m) => m[1]);
    for (const t of condTables) if (!tb.includes(t)) fail(`${t}: 手引きの「数える前に消す行」の表が、${file} の tables にない`);
    const rm = j.removed;
    if (!rm || typeof rm !== 'object' || Array.isArray(rm)) fail(`${file}: removed(removeLoginRows が表ごとに消した行の数)がない`);
    else for (const [k, v] of Object.entries(rm)) {
      if (!condTables.includes(k)) fail(`${k}: ${file} の removed にあり、手引きの「数える前に消す行」にない`);
      else if (!Number.isInteger(v) || v < 0) fail(`${k}: removed の数「${v}」が 0 以上の整数でない`);
    }
  }
  return out;
}
// ── 件数の確かめ、ここまで ──

// 見出しの表を探し、ないときは undefined を返す(table と違い、止めない)。md ありの実行で、前からの手引きが持たない新しい表を、あるときだけ見るため。
const findTable = (file, heading) => tables(read(file)).find((x) => x.head === heading);
// 値を囲む ` を外した字と、中身が空か「<…>」の山かっこのまま(雛形の字のまま)かを見る関数。
// 雛形の山かっこは、値の全体が「<…>」で、引用符の外の中身が日本語の字(ひらがな、かたかな、漢字。語「か」を含む)を持つものとする。
// HTML のタグ(<html lang="ja">)と型(<T>)のような、引用符の外に日本語の字を持たないコードの字と、閉じるタグ「</」を持つ HTML の要素(<button>ログイン</button>)は、雛形の山かっこと見ない。
const bare = (v) => String(v ?? '').trim().replace(/^`(.*)`$/u, '$1').trim();
const JA_CHAR = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const placeholder = (v) => { const b = bare(v); return /^<.*>$/su.test(b) && !b.includes('</') && JA_CHAR.test(b.slice(1, -1).replace(/"[^"]*"|'[^']*'/gu, '')); };
const unfilled = (v) => bare(v) === '' || placeholder(v);
const ALL_ACCOUNTS = 'テスト用のアカウントの全体';
const ALL_COLS = ['名前', 'e2e の名前', '役割', '所属', 'ユーザー名', 'パスワードの変数', '作り方', 'ないときの足し方', '確かめ'];
// 準備の確かめ-土台の群「[準備] テスト用の DB の操作」が持つ、題名の決まった 5 つのテスト。
const CRUD_GROUP = '[準備] テスト用の DB の操作';
const CRUD_TESTS = ['作成: 極端な値の行を足して読める', '読み取り: 行を読み、数え、表と列の一覧を調べられる', '更新: 行の値を変えて読める', '削除: 目印を持つ行だけを消し、件数が前と同じに戻る', '誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける'];
// 手引きの雛形の節(今からの 8 つと、足した 9 つ)。足した節は、欄(「- <欄の名前>: 」の行)か表の列を持ち、rows が true の表は 1 行以上を持つ。
const GUIDE_SECTIONS = ['読んだファイルの一覧', '起動と停止', 'テスト用の環境の分け方', 'ログインの仕方', 'テスト用アカウント', '画面の一覧とたどり方', 'データの作り方', 'サンドボックスの外で実行する操作'];
const GUIDE_ADDED = {
  'テスト用の環境の形': { items: ['形', '根拠', '起動済みのときの応答を確かめる URL'] },
  [ALL_ACCOUNTS]: { cols: ALL_COLS, rows: true },
  '画面の一覧': { cols: ['画面', '実際に開く URL', 'ログインのあとの最初の画面からのたどり方', '開くのに要る値の作り方'], rows: true },
  '画面の言語': { items: ['画面の言語', '根拠', 'e2e.config.ts での指定'] },
  '画面の標準の部品の作りと待ち方と注意すべき動き': { cols: ['部品', '作り', '待ち方', '注意すべき動き'], rows: true },
  '製品の前提': { cols: ['前提', '中身', '根拠'] },
  'データの状態の作り方': { cols: ['状態', '作る手段(画面か API)', '手順', '根拠'] },
  'テストの実行の方法': { items: ['1 本だけ実行するコマンド', '別の設定のファイルで実行するコマンド', 'ログインの setup が先に実行されるか', '同時に実行しない決まり'] },
  'テスト用の DB の操作': { items: ['DB の種類', 'DB に入るコマンド', '確かめに使う表と列', '目印'] },
};
// 表「画面の標準の部品の作りと待ち方と注意すべき動き」の列「部品」が持つ行の種類。
const PART_KINDS = ['マウスを重ねると出る操作', '確認のダイアログ', '遅れて出る表示', '表示し終わったことの見分け方', '一覧を絞り込む操作'];

// 手引きの本文を、見出し「## 」ごとの本文の Map にする。コードの囲みの中の見出しは読まない。見出しの行は本文に入れない。
function sectionsOf(text) {
  const out = new Map();
  let name = null;
  let fence = false;
  for (const l of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const h = fence ? null : l.match(/^##\s+(.+?)\s*$/);
    if (h) { name = h[1]; if (!out.has(name)) out.set(name, []); continue; }
    if (name !== null) out.get(name).push(l);
  }
  return new Map([...out].map(([k, v]) => [k, v.join('\n')]));
}
// 節の本文から、欄「- <名前>: <値>」の値(` を外した字)を返す。ないときは undefined。
const itemOf = (body, name) => { const m = body.match(new RegExp(`^- ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: (.*)$`, 'mu')); return m ? bare(m[1]) : undefined; };

// 表「テスト用のアカウントの全体」の行ごとに、列がすべて埋まり、e2e の名前が英小文字と数字と - で行ごとに違い、パスワードの変数が e2e の名前から決まる名前かを見る。
// 戻り値: 表の e2e の名前の集まり。
function checkAllAccounts(t) {
  const names = new Set();
  const cs = ALL_COLS.map((n) => col(t, n));
  if (cs.some((c) => c < 0)) return names;
  const [ec, pc] = [cs[1], cs[5]];
  if (t.rows.length === 0) fail(`表「${ALL_ACCOUNTS}」が 0 行(アプリが持つテスト用のアカウントを、役割と所属の組ごとにすべて書く)`);
  for (const r of t.rows) {
    const e = r[ec] ?? '';
    ALL_COLS.forEach((n, i) => { if (unfilled(r[cs[i]])) fail(`${ALL_ACCOUNTS} ${e || '(e2e の名前が空)'}: 列「${n}」が空か「<…>」のまま`); });
    if (!/^[a-z0-9-]+$/.test(e)) fail(`${ALL_ACCOUNTS} ${e}: e2e の名前が、英小文字と数字と - だけの字でない`);
    if (names.has(e)) fail(`${ALL_ACCOUNTS} ${e}: e2e の名前が 2 行以上にある`);
    names.add(e);
    const want = `E2E_USER_${e.toUpperCase().replaceAll('-', '_')}_PASSWORD`;
    if (bare(r[pc]) !== want) fail(`${ALL_ACCOUNTS} ${e}: パスワードの変数が「${bare(r[pc])}」で、${want} でない`);
  }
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
  // prep <テストデータの計画> <工程> <report.json>: 作るデータが「なし」でない行ごとに、群「[準備] <工程>-<ID>」のテストが合格。
  prep() {
    const [plan, stage, report] = args;
    if (!plan || !stage || !report) usage('prep <テストデータの計画> <工程> <report.json>');
    const t = table(plan, '-');
    const c = col(t, '作るデータ');
    const rs = results([report]).filter((x) => x.kind === 'test');
    for (const r of t.rows) {
      if (c < 0 || r[c] === 'なし') continue;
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
  // accounts <テストケースの md> <手引き>: テストケースの md の ID ごと、前提条件の「だれ:」の呼び名ごとに、手引きの表「テスト用アカウント」で、
  // 列「テストケースでの呼び名」がその呼び名で、列「使う ID」がその ID を持つ行が 1 行だけあるか、「A か B」の呼び名の役割ごとに 1 行ずつある
  // (2 行以上のときは、列「役割」を表の上からの順に「か」でつないだ字が呼び名と同じ)。「A か B」の呼び名で、役割の 1 つだけの行を持つ形は違反。
  // e2e の名前と、呼び名と役割と所属の組は、行ごとに違う。役割は呼び名の中の語で、所属は呼び名の中の語か「なし」。
  // 表「テスト用のアカウントの全体」は checkAllAccounts で見て、表「テスト用アカウント」の各行の e2e の名前が、その表にあるかを見る。
  // 呼び名が仮-番号を持ち、列「確かめ」が「作らない」の行(テストケースが利用者を決めていない行)は、アプリのアカウントでないので、この確かめから除く。
  // md の引数が - のとき(土台の実行)は、md を読まず、表「テスト用のアカウントの全体」を要るものとし、表「テスト用アカウント」は 0 行でよい。
  // md ありのときは、表「テスト用のアカウントの全体」があるときだけ見る(ないことは、準備の検査 12 の guide が見る)。
  accounts() {
    const [md, guide] = args;
    if (!md || !guide) usage('accounts <テストケースの md か -> <手引き>');
    const whole = md === '-' ? table(guide, ALL_ACCOUNTS) : findTable(guide, ALL_ACCOUNTS);
    const known = whole ? checkAllAccounts(whole) : null;
    const listed = (t) => { const [ec, nc, ac] = ['e2e の名前', 'テストケースでの呼び名', '確かめ'].map((n) => t.cols.indexOf(n)); if (known && ec >= 0) for (const r of t.rows) if (!(r[ac] === '作らない' && /仮-\d+/.test(r[nc] ?? '')) && !known.has(r[ec])) fail(`テスト用アカウント ${r[ec]}: e2e の名前が、表「${ALL_ACCOUNTS}」にない`); };
    if (md === '-') { const t = findTable(guide, 'テスト用アカウント'); if (t) listed(t); return; }
    const { who } = needsOf(md);
    const t = table(guide, 'テスト用アカウント');
    const nc = col(t, 'テストケースでの呼び名');
    const ic = col(t, '使う ID');
    const ec = col(t, 'e2e の名前');
    const rc = col(t, '役割');
    const gc = col(t, '所属');
    if (nc < 0 || ic < 0 || ec < 0 || rc < 0 || gc < 0) return;
    for (const [name, ids] of who) {
      // 「A か B」の「か」は、括弧と鉤括弧の外の「か」だけとする(括弧の中は、呼び名の説明)。
      const bare = name.replace(/[(（「][^)）」]*[)）」]/g, '');
      for (const id of ids) {
        const rows = t.rows.filter((r) => r[nc] === name && splitIds(r[ic]).includes(id));
        const roles = rows.map((r) => r[rc]);
        if (rows.length === 0) fail(`${id}: 呼び名「${name}」で、列「使う ID」にこの ID を持つ行が 0 行ある(1 行か、「A か B」の呼び名の役割ごとに 1 行のはず)`);
        else if (rows.length === 1 && roles[0] !== bare && bare.split('か').includes(roles[0])) fail(`${id}: 呼び名「${name}」で、列「役割」が「${roles[0]}」の 1 行だけがある(「A か B」の呼び名は、役割を 1 つに選ばず、役割ごとに 1 行を持つ)`);
        else if (rows.length > 1 && (roles.join('か') !== bare || new Set(roles).size !== roles.length)) fail(`${id}: 呼び名「${name}」で、列「使う ID」にこの ID を持つ行が ${rows.length} 行あり、列「役割」を「か」でつなぐと「${roles.join('か')}」で、呼び名と違う(1 行か、「A か B」の呼び名の役割ごとに 1 行のはず)`);
      }
    }
    for (const [label, key] of [['e2e の名前', (r) => r[ec]], ['呼び名と役割と所属の組', (r) => `${r[nc]}、${r[rc]}、${r[gc]}`]]) {
      const seen = new Set();
      for (const r of t.rows) { if (seen.has(key(r))) fail(`${label}「${key(r)}」の行が 2 行以上ある`); seen.add(key(r)); }
    }
    // 役割と所属は、前提条件の呼び名が書く語だけから決める。役割は呼び名の中の語で、所属は呼び名の中の語か「なし」。
    for (const r of t.rows) {
      if (!r[rc] || !String(r[nc] ?? '').includes(r[rc])) fail(`呼び名「${r[nc]}」の行の役割「${r[rc]}」が、呼び名の中の語でない(テストベースやアプリのコードから決めない)`);
      if (r[gc] !== 'なし' && !(r[gc] && String(r[nc] ?? '').includes(r[gc]))) fail(`呼び名「${r[nc]}」の行の所属「${r[gc]}」が、呼び名の中の語か「なし」でない(テストベースやアプリのコードから決めない)`);
    }
    listed(t);
  },
  // needs <テストケースの md> <手引き> <突き合わせ>: テストケースの md の前提条件(形に合う行)から作った呼び名ごとの ID と、「データ:」の文ごとの ID が、
  // 手引きの表「テスト用アカウント」(呼び名が同じ行の列「使う ID」を合わせたもの)と表「要るデータ」(列「条件」が文と同じ 1 行の列「ID」)と同じ。
  // 前提条件が形に合わない行は、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持ち、形に合う行は 1 行以上ある。
  needs() {
    const [md, guide, match] = args;
    if (!md || !guide || !match) usage('needs <テストケースの md> <手引き> <突き合わせ>');
    const { who, data, loose, formed } = needsOf(md);
    if (formed === 0) fail('テストケースの md に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない');
    const p = tables(read(match)).find((x) => x.head === 'テストケースの修正の提案');
    const pid = p ? p.cols.indexOf('ID') : -1;
    for (const id of loose) if (!(pid >= 0 && p.rows.some((x) => x[pid] === id))) fail(`${id}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「テストケースの修正の提案」にこの ID の行がない`);
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const check = (label, t, keyCol, idCol, want, one) => {
      const kc = col(t, keyCol);
      const ic = col(t, idCol);
      if (kc < 0 || ic < 0) return;
      for (const [k, ids] of want) {
        const rows = t.rows.filter((r) => r[kc] === k);
        const got = [...new Set(rows.flatMap((r) => splitIds(r[ic])))].sort();
        const exp = [...ids].sort();
        if (rows.length === 0) fail(`${label}「${k}」の行がない(テストケースの md の ${exp.join('、')} が使う)`);
        else if (one && rows.length > 1) fail(`${label}「${k}」の行が ${rows.length} 行ある(1 行のはず)`);
        else if (!same(got, exp)) fail(`${label}「${k}」の列「${idCol}」が ${got.join('、') || '空'} で、テストケースの md から作った ${exp.join('、')} と違う`);
      }
      for (const r of t.rows) if (!want.has(r[kc])) fail(`${label}「${r[kc]}」は、テストケースの md の前提条件にない`);
    };
    check('呼び名', table(guide, 'テスト用アカウント'), 'テストケースでの呼び名', '使う ID', who, false);
    check('要るデータの条件', table(guide, '要るデータ'), '条件', 'ID', data, true);
  },
  // verified <手引き> <工程> <setup の report.json> <prep の report.json>: 列「確かめ」が、すべての行で「通った」で、行ごとに根拠のテストが合格している。
  // アカウントの行の根拠は、題名「<e2e の名前> でログインする」のテスト(e2e の名前は行ごとに違う)。要るデータの行の根拠は、列「ID」の ID ごとの群「[準備] <工程>-<ID>」で、
  // 群のテストがすべて合格し、題名「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」のテストを持つ。
  verified() {
    const [guide, stage, setup, prepReport] = args;
    if (!guide || !stage || !setup || !prepReport) usage('verified <手引き> <工程> <setup の report.json> <prep の report.json>');
    const rs = results([setup, prepReport]);
    const title = (x) => x.titlePath[x.titlePath.length - 1];
    const EVIDENCE = ['手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める'];
    // 呼び名か条件が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)は、作らずに、列「確かめ」を「作らない」にしてよい。
    const unmade = (key, v) => v === '作らない' && /仮-\d+/.test(key ?? '');
    // 工程が「土台」のとき(土台の実行)は、表「テスト用のアカウントの全体」を要るものとし、表「テスト用アカウント」と「要るデータ」は、あるときだけ見る。
    // md ありのときは、表「テスト用のアカウントの全体」があるときだけ見る(前からの手引きの合否を変えない)。
    const base = stage === '土台';
    const pick = (h, need) => (need ? table(guide, h) : findTable(guide, h));
    const whole = pick(ALL_ACCOUNTS, base);
    const login = (e) => rs.some((x) => title(x) === `${e} でログインする` && x.status === 'passed');
    const [we, wa] = whole ? [col(whole, 'e2e の名前'), col(whole, '確かめ')] : [-1, -1];
    if (we >= 0 && wa >= 0) for (const r of whole.rows) {
      if (r[wa] !== '通った') fail(`${ALL_ACCOUNTS} ${r[we]}: 確かめが「${r[wa]}」`);
      else if (!login(r[we])) fail(`${ALL_ACCOUNTS} ${r[we]}: 確かめが「通った」で、合格した「${r[we]} でログインする」のテストが report にない`);
    }
    const a = pick('テスト用アカウント', !base) ?? { head: 'テスト用アカウント', cols: ['e2e の名前', '確かめ'], rows: [] };
    const ec = col(a, 'e2e の名前');
    const ac = col(a, '確かめ');
    const nc = a.cols.indexOf('テストケースでの呼び名');
    if (ec >= 0 && ac >= 0) {
      const seen = new Set();
      for (const r of a.rows) {
        if (seen.has(r[ec])) fail(`テスト用アカウント ${r[ec]}: e2e の名前が 2 行以上にあり、1 本のテストで 2 行を確かめられない`);
        seen.add(r[ec]);
        if (unmade(r[nc], r[ac])) continue;
        if (r[ac] !== '通った') fail(`テスト用アカウント ${r[ec]}: 確かめが「${r[ac]}」`);
        else if (!rs.some((x) => title(x) === `${r[ec]} でログインする` && x.status === 'passed')) fail(`テスト用アカウント ${r[ec]}: 確かめが「通った」で、合格した「${r[ec]} でログインする」のテストが report にない`);
      }
    }
    const d = pick('要るデータ', !base);
    if (!d) return;
    const ic = col(d, 'ID');
    const dc = col(d, '確かめ');
    const kc = d.cols.indexOf('条件');
    if (ic < 0 || dc < 0) return;
    for (const r of d.rows) {
      if (unmade(r[kc], r[dc])) continue;
      if (r[dc] !== '通った') { fail(`要るデータ ${r[ic]}: 確かめが「${r[dc]}」`); continue; }
      for (const id of splitIds(r[ic])) {
        const mine = rs.filter((x) => x.titlePath[0] === `[準備] ${stage}-${id}`);
        if (mine.length === 0 || !mine.every((x) => x.status === 'passed') || !mine.some((x) => EVIDENCE.includes(title(x)))) fail(`要るデータ ${id}: 確かめが「通った」で、群「[準備] ${stage}-${id}」に、すべて合格し「${EVIDENCE.join('」か「')}」を持つテストがない`);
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
    const settled = (tb, r) => { const row = mi < 0 ? undefined : mt.rows.find((x) => x[mi] === idOf(tb, r)); return !row || !row.join(' | ').includes(r[tb.cols.indexOf('元の文')] ?? ''); };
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
  // urls <テストケースの md> <手引き>: tests/、prep/、services/、.e2e/try-files/ の中の、コードの拡張子のすべてのファイル(tests/auth.setup.e2e.ts を含む)を、
  // 手引きの節「ログインの仕方」の 2 つの URL とともに、checkOpenUrls で確かめる。
  // md の引数が - のとき(土台の実行)は、テストケースの行がないものとして確かめる(auth.setup は手引きの 2 つの URL だけを開き、ほかのファイルは URL を開かない)。
  urls() {
    const [md, guide] = args;
    if (!md || !guide) usage('urls <テストケースの md か -> <手引き>');
    const files = walk(URL_ROOTS.map((r) => path.join(...r.split('/'))), null)
      .filter((f) => CODE_EXT.test(f))
      .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
    if (md === '-') { checkOpenUrls({ stage: '土台', cases: [], files, login: loginUrlsFrom(read(guide)) }).forEach(fail); return; }
    const stage = read(md).split('\n')[0].match(/^#\s+(.+)のテストケース\s*$/)?.[1];
    if (!stage) usage(`テストケースの md の 1 行目が「# <工程>のテストケース」でない: ${md}`);
    const t = table(md, '-');
    const ic = col(t, 'ID');
    const pc = col(t, '前提条件');
    if (ic < 0 || pc < 0) return;
    const [sc, rc] = [t.cols.indexOf('手順'), t.cols.indexOf('準備')];
    const cases = t.rows.map((r) => ({ id: r[ic], pre: r[pc] ?? '', steps: r[sc] ?? '', prep: r[rc] ?? '' }));
    checkOpenUrls({ stage, cases, files, login: loginUrlsFrom(read(guide)) }).forEach(fail);
  },
  // counts <counts.json> <report.json> <手引き>: startedAt が report.json の実行(run.startedAt から report.json を書いた時刻まで)の中の時刻で、
  // tables(DB のカタログから取った表の一覧)が 1 つ以上あり、before と after の表の集まりが tables と同じで、件数が 0 以上の整数で、表ごとに同じ。
  // 表の一覧の確かめ: 手引きの節「データの作り方」の行「- DB のファイル: 」がファイルを指すときは、このスクリプトがそのファイルの表の一覧を読み、tables と比べる。
  // 行「- 表の一覧を取る問い合わせ: 」の文が、counts.json の listQuery と同じで、prep/ か services/ のコードの中にあり、tables の表の名前を引用符で囲んで持たない。
  // 消した行の確かめ: 手引きの行「- 数える前に消す行: 」が、「なし」の 1 行か、表ごとの「<表>: <行の条件>」の行で、その表が tables にあり、
  // counts.json の removed(removeLoginRows の戻り値。表ごとの消した行の数)の表が、その行の表で、数が 0 以上の整数である。
  // counts.json がないときも不合格にする。
  async counts() {
    const [file, report, guide] = args;
    if (!file || !report || !guide) usage('counts <counts.json> <report.json> <手引き>');
    (await checkCounts(file, report, guide)).forEach(fail);
  },
  // secrets [<テストケースの md>]: .env.local の 6 文字以上の値を、コードと md から探す。テストケースの md を渡したときは、その md の中にある値
  // (人が承認したテストケースが字のまま書いたパスワード。このスキルが作った秘密の値でない)を探さない。
  secrets() {
    const [md] = args;
    const given = md ? read(md) : '';
    const all = read('.env.local').split('\n')
      .map((l) => l.match(/^\s*[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/)?.[1]?.trim().replace(/^(['"])(.*)\1$/, '$2'))
      .filter((v) => v && v.length >= 6);
    if (all.length === 0) fail('.env.local に、6 文字以上の値がない');
    const vals = all.filter((v) => !given.includes(v));
    const mds = fs.readdirSync('.').filter((n) => n.endsWith('.md'));
    for (const f of walk(['tests', 'prep', 'services', 'tools', 'e2e.config.ts', ...mds])) {
      let s;
      try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const n = vals.filter((v) => s.includes(v)).length;
      if (n > 0) fail(`${f}: 秘密の値が ${n} 種類ある`);
    }
  },
  // pins: 版が固定の形で、lockfile と同じで、.npmrc が 2 つの設定を持つ。
  pins() {
    const p = JSON.parse(read('package.json'));
    const deps = { ...p.dependencies, ...p.devDependencies };
    const lock = JSON.parse(read('package-lock.json'));
    if (!deps.e2e) fail('package.json に e2e がない');
    for (const [n, v] of Object.entries(deps)) {
      if (!/^\d+\.\d+\.\d+$/.test(v)) fail(`package.json: ${n} の版「${v}」が、^ や ~ のない版の形でない`);
      const got = lock.packages?.[`node_modules/${n}`]?.version;
      if (got !== v) fail(`package-lock.json: ${n} の版が ${got}`);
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
  // guide <手引き>: 雛形の節をすべて見出し「## 」で持ち、足した節が欄と表の列を持ち、欄の値が閉じた選択肢と形に合い、手引きのどの欄の値と表のセルも「<…>」のままでない。
  guide() {
    const [file] = args;
    if (!file) usage('guide <手引き>');
    const text = read(file);
    const secs = sectionsOf(text);
    for (const s of [...GUIDE_SECTIONS, ...Object.keys(GUIDE_ADDED)]) if (!secs.has(s)) fail(`見出し「## ${s}」がない`);
    for (const [s, want] of Object.entries(GUIDE_ADDED)) {
      if (!secs.has(s)) continue;
      const body = secs.get(s);
      for (const k of want.items ?? []) { const v = itemOf(body, k); if (v === undefined) fail(`節「${s}」に、欄「- ${k}: 」がない`); else if (v === '') fail(`節「${s}」の欄「${k}」が空`); }
      if (!want.cols) continue;
      const t = tables(body).find((x) => x.head === '');
      if (!t) { fail(`節「${s}」に、表がない`); continue; }
      for (const c of want.cols) if (!t.cols.includes(c)) fail(`節「${s}」の表に、列「${c}」がない`);
      if (want.rows && t.rows.length === 0) fail(`節「${s}」の表が 0 行`);
      if (s === '画面の標準の部品の作りと待ち方と注意すべき動き') for (const k of PART_KINDS) if (!t.rows.some((r) => (r[t.cols.indexOf('部品')] ?? '').includes(k))) fail(`節「${s}」の表に、列「部品」が「${k}」を持つ行がない`);
    }
    const item = (s, k) => (secs.has(s) ? itemOf(secs.get(s), k) : undefined);
    const shape = item('テスト用の環境の形', '形');
    if (shape !== undefined && !['実行のたびに立てて止める', '起動済みのテスト専用の環境を使う'].includes(shape)) fail(`欄「形」が「${shape}」で、「実行のたびに立てて止める」か「起動済みのテスト専用の環境を使う」でない`);
    const lang = item('画面の言語', '画面の言語');
    if (lang !== undefined && !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lang)) fail(`欄「画面の言語」が「${lang}」で、ja-JP のような BCP 47 の語でない`);
    const spec = item('画面の言語', 'e2e.config.ts での指定');
    if (lang !== undefined && spec !== undefined && !spec.includes(`locale: '${lang}'`)) fail(`欄「e2e.config.ts での指定」が、locale: '${lang}' を持たない`);
    const kind = item('テスト用の DB の操作', 'DB の種類');
    if (kind !== undefined && !['sqlite', 'postgres', 'mysql', 'sqlserver'].includes(kind)) fail(`欄「DB の種類」が「${kind}」で、sqlite、postgres、mysql、sqlserver のどれでもない`);
    const use = item('テスト用の DB の操作', '確かめに使う表と列');
    if (use !== undefined && !/^[^:\s][^:]*:\s*\S/u.test(use)) fail(`欄「確かめに使う表と列」が「${use}」で、「<表>: <文字の列>」の形でない`);
    const mark = item('テスト用の DB の操作', '目印');
    if (mark !== undefined && !mark.startsWith('E2E-')) fail(`欄「目印」が「${mark}」で、E2E- で始まらない`);
    let fence = false;
    text.split('\n').forEach((l, i) => {
      if (/^\s*(```|~~~)/.test(l)) fence = !fence;
      if (fence) return;
      const m = l.match(/^\s*- ([^:]+): (.*)$/u);
      if (m && unfilled(m[2]) && bare(m[2]) !== '') fail(`${file}:${i + 1}: 欄「${m[1]}」の中身が「<…>」のまま`);
      if (l.trim().startsWith('|') && l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).some((c) => bare(c) !== '' && unfilled(c))) fail(`${file}:${i + 1}: 表の行に、中身が「<…>」のままのセルがある`);
    });
  },
};

if (!COMMANDS[cmd]) usage(`確かめの名前は ${Object.keys(COMMANDS).join('、')} のどれか`);
await COMMANDS[cmd]();
for (const e of errors) console.log(e);
for (const n of notes) console.log(n);
console.log(errors.length > 0 ? `問題あり: ${cmd} ${errors.length} 件` : `問題なし: ${cmd}`);
process.exit(errors.length > 0 ? 1 : 0);
