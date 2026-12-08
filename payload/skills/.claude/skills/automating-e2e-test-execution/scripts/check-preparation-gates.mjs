#!/usr/bin/env node
// テスト準備の関門 11 個を流して確かめる(step 2-4)。カレントのフォルダは <e2e のフォルダ>。
// 使い方: node check-preparation-gates.mjs <工程>
// 関門ごとに、違反の行と「関門 <名前>: 終了コード <値>」の行を出す。秘密の値と npm の出力は出さない。
// 終了コード: 0 はすべて合格、1 は不合格あり、2 は呼び出しの誤りか、読むファイルがない(counts.json がないときは 1)。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [stage] = process.argv.slice(2);
if (!stage) { console.log('呼び出しの誤り: check-preparation-gates.mjs <工程>'); process.exit(2); }
// 元のテストケースの md のパスは、setting-up-e2e-testing が e2e のフォルダに書いた場所のファイル(テストケースの場所-<工程>.txt)の 1 行目とする。元の md は読むだけで、書き換えない。
const PLACE = `テストケースの場所-${stage}.txt`;
const MD = fs.existsSync(PLACE) ? fs.readFileSync(PLACE, 'utf8').split('\n')[0].trim() : PLACE;
const PLAN = `テストデータの計画-${stage}.md`;
const MATCH = `突き合わせ-${stage}.md`;
const GUIDE = '手引き.md';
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
const splitIds = (v) => (v ?? '').split('、').map((s) => s.trim()).filter(Boolean);

// テストケースの md の前提条件から、呼び名ごとの ID と、「データ:」の文(末尾の「。」を除く)ごとの ID を集める。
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
    for (const n of pre.match(/だれ: ([^。]+)。/)[1].split('、').map((s) => s.trim())) if (n && n !== 'ログインしていない') add(who, n, r[ic]);
    const d = pre.match(/データ: (.+)。\s*$/)[1].trim();
    if (d !== 'なし') add(data, d, r[ic]);
  }
  return { who, data, loose, formed };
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

// 画面を開く呼び出しを集める。拾う形: 受け手の名前によらない .open、.goto、.navigate、.visit と、その名前の 1 つの文字列のリテラルの添字([ 'open' ])の呼び出しと、
// 前に . のない open( と goto( と、location.assign(、location.replace(。
// 違反として拾う形: 前に . のない open と goto の参照、.open ほかの呼び出しでない参照、分割代入で open、goto、location を受ける形、
// 添字が 1 つの文字列のリテラルでない呼び出し、history.pushState(、history.replaceState(、location を左辺に持つ代入、.setContent(、.route(、
// 文字列のリテラルの中に location か goto( か open( を持つ evaluate( と addInitScript(。コメントと、文字列と正規表現のリテラルの中は拾わない。
// 戻り値: { at, line, url, raw } の配列。url は、第 1 引数が文字列のリテラルだけで(末尾のカンマは許す)、${…} の中に引用符と ? と # と & を持たないときだけ、
// ${…} を \u0000 に置き換えた字を持つ。それ以外は null。
function findOpenCalls(text) {
  const s = blankCode(text);
  const bare = blankCode(text, true);
  const lines = text.split('\n');
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const lineText = (i) => lines[lineOf(i) - 1].trim();
  const out = [];
  const bad = (i, raw) => out.push({ at: i, line: lineOf(i), url: null, raw });
  const code = (i) => bare[i] === s[i];
  const N = 'open|goto|navigate|visit';
  const re = new RegExp(`\\.\\s*(?:${N})(?![\\w$])|\\[\\s*(['"\`])(?:${N})\\1\\s*\\]|(?<![.\\w$])(?:open|goto)(?![\\w$])|\\blocation\\s*\\.\\s*(?:assign|replace)(?![\\w$])`, 'g');
  let m;
  while ((m = re.exec(s))) {
    if (!code(m.index)) continue;
    let at = m.index + m[0].length;
    const skip = () => { while (/\s/.test(s[at] ?? '')) at++; };
    skip();
    if (/^[A-Za-z_$]/.test(m[0]) && /^(open|goto)$/.test(m[0]) && /^\??\s*:(?!:)/.test(s.slice(at))) continue;
    if (s[at] !== '(') { bad(m.index, lineText(m.index)); continue; }
    at++;
    skip();
    const q = s[at];
    let end = -1;
    if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
    const lit = end < 0 ? '' : s.slice(at + 1, end);
    const holes = q === '`' ? [...lit.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]) : [];
    if (end < 0 || !/^\s*,?\s*\)/.test(s.slice(end + 1)) || holes.some((h) => /['"`?#&]/.test(h))) { bad(m.index, s.slice(at).split('\n')[0].replace(/\)\s*;?\s*$/, '').trim()); continue; }
    out.push({ at: m.index, line: lineOf(m.index), url: q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit, raw: lit });
  }
  const always = [
    /\[([^\]\n]*)\]\s*\(/g,
    /\bhistory\s*\.\s*(?:pushState|replaceState)\s*\(/g,
    /\blocation\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g,
    /\[\s*(['"`])location\1\s*\]\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g,
    /\.\s*(?:setContent|route)\s*\(/g,
  ];
  for (const [k, r] of always.entries()) {
    for (const x of s.matchAll(r)) {
      if (!code(x.index)) continue;
      if (k === 0 && /^\s*(['"`])[^'"`]*\1\s*$/.test(bare.slice(x.index + 1, x.index + 1 + x[1].length))) continue;
      bad(x.index, lineText(x.index));
    }
  }
  for (const x of s.matchAll(/\b(?:evaluate|addInitScript)\s*\(/g)) {
    if (!code(x.index)) continue;
    const [a, b] = argsSpan(bare, x.index + x[0].length - 1);
    const inStrings = [...s.slice(a, b)].map((ch, k) => (bare[a + k] === ch ? ' ' : ch)).join('');
    if (/location|goto\s*\(|open\s*\(/.test(inStrings)) bad(x.index, lineText(x.index));
  }
  for (const x of s.matchAll(/\{([^{}]*)\}/g)) {
    if (!code(x.index) || !/(?<![.\w$])(?:open|goto|location)(?![\w$])/.test(bare.slice(x.index, x.index + x[0].length))) continue;
    const before = s.slice(0, x.index);
    const after = s.slice(x.index + x[0].length);
    if (/\b(?:const|let|var)\s*$/.test(before) || /^\s*=(?![=>])/.test(after) || /^\s*\)\s*=>/.test(after) || /\bfunction\s*[\w$]*\s*\(\s*$/.test(before)) bad(x.index, lineText(x.index));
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

// tests/auth.setup.e2e.ts の最初の、文字列のリテラルを開く呼び出しの URL(ログインの画面)を返す。ないときは null。
const loginUrlFrom = (text) => findOpenCalls(text).find((c) => c.url !== null)?.url ?? null;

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

// テストケースの md の前提条件の「画面:」から、ID ごとの開いてよい URL(0 個か 1 個)を作る。括弧の中の読点のあとの語は読まない。
// 括弧の中が / か origin 付きの URL ならその URL とする。括弧の中が仮-番号の画面と、括弧のない画面は、テストケースが URL を決めていないので、
// 手引きの表から URL を引かず(screens は読まない)、どの URL も開かせない(その行は、表「テストケースの修正の提案」に回し、関門 6 の undecided が確かめる)。
// 戻り値: { urls: ID から URL の配列への Map, errors: 空の配列(URL を決めていない ID は、違反の行にせず、どの URL も許さない) }。
function startUrls(cases, screens) {
  const urls = new Map();
  const errors = [];
  const isUrl = (u) => /^(https?:\/\/|\/)/.test(u);
  for (const { id, pre } of cases) {
    const v = pre.match(/画面: ([^。]+)。/)?.[1]?.trim() ?? '';
    const m = v.match(/^(.*?)[((]([^))]*)[))]$/);
    const inner = m ? m[2].split('、')[0].trim() : '';
    urls.set(id, isUrl(inner) ? [inner] : []);
  }
  return { urls, errors };
}

// テストのファイルと準備の部品の、画面を開く呼び出しと、読む部品のパスを確かめる。
// 引数: stage は工程の語。cases はテストケースの md の行の { id, pre }(pre は列「前提条件」の字)。screens は手引きの表「画面の一覧とたどり方」の行の { name, url }。
// files は { path, text } の配列(path は e2e のフォルダからの / で区切ったパス。tests/auth.setup.e2e.ts は入れない)。loginUrl は loginUrlFrom の値か null。
// roots は読むフォルダ(既定は URL_ROOTS)。
// ID の目印は、tests/ の直下の <工程>-<ID>.e2e.* と、.e2e/try-files/ の直下の 試し-<ID>.e2e.* のファイルの名前と、
// tests/準備の確かめ-<工程>.e2e.* の中の describe('[準備] <工程>-<ID>' の呼び出しだけとする。
// ID のある呼び出しは、その ID の「画面:」の URL 1 つと、clearState( か credentials.user( の呼び出しのあとのログインの画面だけを開いてよい。ID のない呼び出しは、すべて違反。
// 読む部品のパスは、相対のパス(roots の中か、e2e のフォルダの直下のファイルで、テストのファイルでないもの)と、パッケージの名前(@ か英字で始まる)だけを許す。
// 戻り値: 違反の行(「<ファイル>:<行>: <URL かリテラルでない引数の字>(<開いてよい URL>)」、読む部品の行、URL を決められない ID の行)の配列。
function checkOpenUrls({ stage, cases, screens, files, loginUrl, roots = URL_ROOTS }) {
  const { urls, errors } = startUrls(cases, screens);
  const out = [...errors];
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ids = cases.map((c) => c.id);
  const alt = [...ids].sort((a, b) => b.length - a.length).map(esc).join('|');
  const byName = new RegExp(`^(?:tests/${esc(stage)}|\\.e2e/try-files/試し)-(${alt})\\.e2e\\.[a-z]+$`, 'u');
  const prepFile = new RegExp(`^tests/準備の確かめ-${esc(stage)}\\.e2e\\.[a-z]+$`, 'u');
  const mark = new RegExp(`\\bdescribe\\s*\\(\\s*(['"\`])\\[準備\\] ${esc(stage)}-(${alt})\\1`, 'gu');
  const list = (us) => (us.length > 0 ? us.join('、') : 'なし');
  const inside = (p) => roots.some((r) => p === r || p.startsWith(`${r}/`)) || (!p.includes('/') && !p.startsWith('..'));
  for (const f of files) {
    const s = blankCode(f.text);
    const bare = blankCode(f.text, true);
    const own = ids.length > 0 ? f.path.match(byName)?.[1] : undefined;
    const marks = !own && ids.length > 0 && prepFile.test(f.path) ? [...s.matchAll(mark)].map((m) => ({ at: m.index, id: m[2] })) : [];
    for (const c of findOpenCalls(f.text)) {
      const id = own ?? marks.filter((x) => x.at < c.at).pop()?.id;
      const allowed = id ? urls.get(id) ?? [] : [];
      const relogin = Boolean(id) && loginUrl !== null && /\b(clearState|credentials\s*\.\s*user)\s*\(/.test(bare.slice(0, c.at));
      if (c.url !== null && (allowed.some((p) => urlMatches(p, c.url)) || (relogin && urlMatches(loginUrl, c.url)))) continue;
      const note = id ? `${id} が開いてよい URL: ${list(allowed)}` : 'テストケースの ID を持たない部品は URL を開かない';
      out.push(`${f.path}:${c.line}: ${c.raw}(${note})`);
    }
    for (const x of findImports(f.text)) {
      const where = `${f.path}:${x.line}:`;
      if (x.spec === null) { const raw = s.slice(x.at).split('\n')[0].trim(); out.push(`${where} ${raw}(${raw.startsWith('createRequire') ? 'createRequire で部品を読まない' : '読む部品のパスが文字列のリテラルでない'})`); continue; }
      if (/^(node:|@[\w.-]+\/|[A-Za-z][\w.-]*(\/|$))/.test(x.spec)) continue;
      if (!x.spec.startsWith('.')) { out.push(`${where} import ${x.spec}(相対のパスかパッケージの名前でない)`); continue; }
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(f.path), x.spec));
      if (!inside(to)) out.push(`${where} import ${x.spec}(${roots.join('、')} と e2e のフォルダの直下の外の部品を読まない)`);
      else if (/\.e2e(\.[a-z]+)?$/.test(to)) out.push(`${where} import ${x.spec}(テストのファイルを部品として読まない)`);
    }
  }
  return out;
}
// ── URL を開く呼び出しの確かめ、ここまで ──

// ── 値と画面の URL を決めていない行の確かめ。setting-up-e2e-testing の check-e2e-setup.mjs と automating-e2e-test-execution の check-preparation-gates.mjs に、ここから undecidedRows までを同じ形で写す。──
// 引数: a はテストケースの md の最初の表、b は突き合わせの最初の表、p は表「テストケースの修正の提案」か undefined(どれも { cols, rows })。列があることは、呼ぶ側が確かめる。
// 値を決めていない行: 列「準備」「手順」「期待結果」と、前提条件の「画面:」のほかに仮-番号を持つ行。画面の URL を決めていない行: 前提条件の「画面:」が
// 「なし」で始まらず、括弧の頭が / か origin 付きの URL でない行(仮-番号の画面と、括弧のない画面)。どちらも種類に「値を決めていない」を持ち、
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
    const screen = pre.match(/画面: ([^。]+)。/)?.[1]?.trim() ?? '';
    const inner = screen.match(/[((]([^))]*)[))]$/)?.[1]?.split('、')[0]?.trim() ?? '';
    const onScreen = screen !== '' && !screen.startsWith('なし') && !/^(https?:\/\/|\/)/.test(inner);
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

// setting-up-e2e-testing の確かめ undecided の untriedRows と同じ確かめ。前提条件の「画面:」の URL をテストケースが決めていない行(仮-番号の画面と、
// 括弧のない画面)が、試しのテストのファイル(tests/ と .e2e/try-files/ の 試し-<ID>.e2e.*)を持たないかを見る。戻り値: 違反の行の配列。
function untriedRows(a) {
  const [ic, pc] = [a.cols.indexOf('ID'), a.cols.indexOf('前提条件')];
  const names = ['tests', '.e2e/try-files'].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).map((f) => `${d}/${f}`) : []));
  const out = [];
  for (const r of a.rows) {
    const screen = (r[pc] ?? '').match(/画面: ([^。]+)。/)?.[1]?.trim() ?? '';
    const inner = screen.match(/[((]([^))]*)[))]$/)?.[1]?.split('、')[0]?.trim() ?? '';
    if (screen === '' || screen.startsWith('なし') || /^(https?:\/\/|\/)/.test(inner)) continue;
    for (const f of names.filter((n) => new RegExp(`/試し-${r[ic].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.e2e\\.[a-z]+$`, 'u').test(n))) out.push(`${r[ic]}: 前提条件の「画面:」の URL をテストケースが決めていない行に、試しのテストのファイル ${f} がある(試しを書かず、修正の提案だけにする)`);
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
// e2e の流しを流し、終了コードと、流しが書いた report.json を確かめる。
function runAndReport(args, report) {
  const r = npm(args);
  if (r.status !== 0) fail(`npm ${args.join(' ')} の終了コードが ${r.status}`);
  if (!fs.existsSync(report)) { fail(`${report} がない`); return []; }
  checkReport(report);
  return results([report]).filter((x) => x.kind === 'test');
}

const GATES = [
  // 関門 1: 版が固定の形で、lockfile の版と同じで、.npmrc が 2 つの設定を持つ。
  ['pins', () => {
    const p = readJson('package.json');
    const deps = { ...p.dependencies, ...p.devDependencies };
    const lock = readJson('package-lock.json');
    if (!deps.e2e) fail('package.json に e2e がない');
    for (const [n, v] of Object.entries(deps)) {
      if (!/^\d+\.\d+\.\d+$/.test(v)) fail(`package.json: ${n} の版「${v}」が、^ や ~ のない版の形でない`);
      const got = lock.packages?.[`node_modules/${n}`]?.version;
      if (got !== v) fail(`package-lock.json: ${n} の版が ${got}`);
    }
    const rc = read('.npmrc').split('\n').map((s) => s.trim());
    for (const k of ['save-exact=true', 'engine-strict=true']) if (!rc.includes(k)) fail(`.npmrc に ${k} がない`);
  }],
  // 関門 2: e2e の telemetry の出力が Status: disabled を持ち、保存した設定が止めた状態。
  ['telemetry', () => {
    const r = npm(['run', 'e2e', '--', 'telemetry']);
    if (r.status !== 0 || !/Status: disabled/.test(r.out)) fail('npm run e2e -- telemetry の出力が「Status: disabled」を持たない');
    if (readJson('.config/e2e/telemetry.json').enabled !== false) fail('.config/e2e/telemetry.json の enabled が false でない');
  }],
  // 関門 3: e2e が流せる。
  ['doctor', () => {
    const r = npm(['run', 'e2e', '--', 'doctor', '--json']);
    if (r.status !== 0) fail(`npm run e2e -- doctor --json の終了コードが ${r.status}`);
  }],
  // 関門 4: setup と、保存したログインの状態を戻すテストが合格する。
  ['setup', () => {
    runAndReport(['run', 'e2e', '--', 'run', 'tests/auth.setup.e2e.ts', '--output', 'results/setup'], 'results/setup/report.json');
  }],
  // 関門 5: テストデータの計画の行がテストケースの md と 1 行ずつ同じで、消し方が空でなく、準備の流しと群「[準備] <工程>-<ID>」が合格し、
  // 試しを全件流す流し(results/try/report.json)の中で数えた、サービスの起動のときと流しの終わりの、DB のカタログから取った表ごとの件数が、0 以上の整数で同じ。
  ['計画と prep', () => {
    const plan = table(PLAN, '-');
    checkTable(plan, PLAN, ['ID', table(MD, '-'), 'ID'], { 作るデータ: '.', 消し方: '.', 読むデータ: '.', fixture: '.' });
    const rs = runAndReport(['run', 'prep:check'], 'results/prep/report.json');
    const c = col(plan, '作るデータ');
    for (const r of plan.rows) {
      if (c < 0 || r[c] === 'なし') continue;
      const name = `[準備] ${stage}-${r[0]}`;
      const mine = rs.filter((x) => x.titlePath?.[0] === name);
      if (mine.length === 0) fail(`${r[0]}: 「${name}」のテストがない`);
      for (const x of mine) if (x.status !== 'passed') fail(`${r[0]}: ${x.status}`);
    }
    const run = readJson(TRY_REPORT).run ?? {};
    let j;
    try { j = JSON.parse(fs.readFileSync(COUNTS, 'utf8')); } catch { fail(`${COUNTS}: 読めないか、JSON でない`); return; }
    const from = Date.parse(run.startedAt ?? '');
    const to = fs.statSync(TRY_REPORT).mtimeMs;
    const at = Date.parse(j.startedAt ?? '');
    if (Number.isNaN(at) || Number.isNaN(from) || at < from || at > to) fail(`${COUNTS}: startedAt「${j.startedAt}」が、${TRY_REPORT} の流し(${run.startedAt} から report.json を書いた時刻まで)の中の時刻でない`);
    const tb = Array.isArray(j.tables) ? j.tables : [];
    const b = j.before ?? {};
    const a = j.after ?? {};
    if (tb.length === 0) fail(`${COUNTS}: tables に表がない`);
    for (const k of tb) {
      for (const [name, x] of [['before', b], ['after', a]]) {
        if (!(k in x)) fail(`${COUNTS}: ${k}: 表の一覧にあり、${name} にない`);
        else if (!Number.isInteger(x[k]) || x[k] < 0) fail(`${COUNTS}: ${k}: ${name} の件数「${x[k]}」が 0 以上の整数でない`);
      }
    }
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (!tb.includes(k)) fail(`${COUNTS}: ${k}: before か after にあり、表の一覧にない`);
      else if (k in b && k in a && b[k] !== a[k]) fail(`${COUNTS}: ${k}: 前 ${b[k]}、後 ${a[k]}`);
    }
  }],
  // 関門 6: 突き合わせのすべての行が種類と扱いを持ち、表「テストケースの修正の提案」が決まった列を持つ。テストケースが決めていない値をアプリから埋めた種類「埋める」は違反。
  // このスキルは、人が setting-up-e2e-testing のあとに列「承認」を書いてから流すので、確かめ proposals(承認が空か前の写しと同じ)は流さず、
  // 承認が空か「しない」であることを確かめる。承認が「する」の提案は、元の md に入れてから流し直すもので、このスキルは提案をどのファイルにも入れないので、違反とする。
  // setting-up-e2e-testing の確かめ undecided と同じ確かめ(undecidedRows)も流す。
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
  // 関門 7: つながる前の行が「なし」の行はつながりが「なし」で、ほかの行は「合う」か「合わない」か「割れたまま」。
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
  // 関門 8: setting-up-e2e-testing の確かめ accounts、needs、verified と同じ確かめ。
  // accounts: テストケースの md の ID ごと、前提条件の「だれ:」の呼び名ごとに、手引きの表「テスト用アカウント」で列「使う ID」にその ID を持つ行が 1 行だけあるか、
  // 「A か B」の呼び名の役割ごとに 1 行ずつある(2 行以上のときは、列「役割」を表の上からの順に「か」でつないだ字が呼び名と同じ)。「A か B」で役割の 1 つだけの行は違反。
  // e2e の名前と、呼び名と役割と所属の組は、行ごとに違う。役割は呼び名の中の語で、所属は呼び名の中の語か「なし」。
  // needs: 手引きの表「テスト用アカウント」と表「要るデータ」が、テストケースの md の前提条件(形に合う行)から作った呼び名ごとの ID と「データ:」の文ごとの ID と同じ。
  // 前提条件が形に合わない行は、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持ち、形に合う行は 1 行以上ある。
  // verified: 列「確かめ」がすべて「通った」で、行ごとに根拠のテスト(題名「<e2e の名前> でログインする」のテストか、群「[準備] <工程>-<ID>」)が合格している。
  // 同じ e2e の名前の 2 行は、1 本のテストで確かめられないので違反。
  ['アカウント', () => {
    const { who, data, loose, formed } = needsOf();
    if (formed === 0) fail('テストケースの md に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない');
    const p = tables(read(MATCH)).find((x) => x.head === PROPOSAL);
    const pid = p ? p.cols.indexOf('ID') : -1;
    for (const id of loose) if (!(pid >= 0 && p.rows.some((x) => x[pid] === id))) fail(`${id}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「${PROPOSAL}」にこの ID の行がない`);
    const acc = table(GUIDE, 'テスト用アカウント');
    const [nc, ic, ec, rc, gc] = ['テストケースでの呼び名', '使う ID', 'e2e の名前', '役割', '所属'].map((n) => col(acc, n));
    if (nc >= 0 && ic >= 0 && ec >= 0 && rc >= 0 && gc >= 0) {
      for (const [name, ids] of who) {
        for (const id of ids) {
          const rows = acc.rows.filter((r) => r[nc] === name && splitIds(r[ic]).includes(id));
          const roles = rows.map((r) => r[rc]);
          if (rows.length === 0) fail(`${id}: 呼び名「${name}」で、列「使う ID」にこの ID を持つ行が 0 行ある(1 行か、「A か B」の呼び名の役割ごとに 1 行のはず)`);
          else if (rows.length === 1 && roles[0] !== name && name.split('か').includes(roles[0])) fail(`${id}: 呼び名「${name}」で、列「役割」が「${roles[0]}」の 1 行だけがある(「A か B」の呼び名は、役割を 1 つに選ばず、役割ごとに 1 行を持つ)`);
          else if (rows.length > 1 && (roles.join('か') !== name || new Set(roles).size !== roles.length)) fail(`${id}: 呼び名「${name}」で、列「使う ID」にこの ID を持つ行が ${rows.length} 行あり、列「役割」を「か」でつなぐと「${roles.join('か')}」で、呼び名と違う(1 行か、「A か B」の呼び名の役割ごとに 1 行のはず)`);
        }
      }
      for (const [label, key] of [['e2e の名前', (r) => r[ec]], ['呼び名と役割と所属の組', (r) => `${r[nc]}、${r[rc]}、${r[gc]}`]]) {
        const seen = new Set();
        for (const r of acc.rows) { if (seen.has(key(r))) fail(`${label}「${key(r)}」の行が 2 行以上ある`); seen.add(key(r)); }
      }
      // 役割と所属は、前提条件の呼び名が書く語だけから決める。役割は呼び名の中の語で、所属は呼び名の中の語か「なし」。
      for (const r of acc.rows) {
        if (!r[rc] || !String(r[nc] ?? '').includes(r[rc])) fail(`呼び名「${r[nc]}」の行の役割「${r[rc]}」が、呼び名の中の語でない(テストベースやアプリのコードから決めない)`);
        if (r[gc] !== 'なし' && !(r[gc] && String(r[nc] ?? '').includes(r[gc]))) fail(`呼び名「${r[nc]}」の行の所属「${r[gc]}」が、呼び名の中の語か「なし」でない(テストベースやアプリのコードから決めない)`);
      }
    }
    const need = table(GUIDE, '要るデータ');
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const check = (label, t, keyCol, idCol, want, one) => {
      const kc = col(t, keyCol);
      const idc = col(t, idCol);
      if (kc < 0 || idc < 0) return;
      for (const [k, ids] of want) {
        const rows = t.rows.filter((r) => r[kc] === k);
        const got = [...new Set(rows.flatMap((r) => splitIds(r[idc])))].sort();
        const exp = [...ids].sort();
        if (rows.length === 0) fail(`${label}「${k}」の行がない(テストケースの md の ${exp.join('、')} が使う)`);
        else if (one && rows.length > 1) fail(`${label}「${k}」の行が ${rows.length} 行ある(1 行のはず)`);
        else if (!same(got, exp)) fail(`${label}「${k}」の列「${idCol}」が ${got.join('、') || '空'} で、テストケースの md から作った ${exp.join('、')} と違う`);
      }
      for (const r of t.rows) if (!want.has(r[kc])) fail(`${label}「${r[kc]}」は、テストケースの md の前提条件にない`);
    };
    check('呼び名', acc, 'テストケースでの呼び名', '使う ID', who, false);
    check('要るデータの条件', need, '条件', 'ID', data, true);
    const rs = results(['results/setup/report.json', 'results/prep/report.json']);
    const title = (x) => (x.titlePath ?? [])[(x.titlePath ?? []).length - 1];
    const EVIDENCE = ['手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める'];
    const ac = col(acc, '確かめ');
    if (ec >= 0 && ac >= 0) {
      const seen = new Set();
      for (const r of acc.rows) {
        if (seen.has(r[ec])) fail(`テスト用アカウント ${r[ec]}: e2e の名前が 2 行以上にあり、1 本のテストで 2 行を確かめられない`);
        seen.add(r[ec]);
        if (r[ac] !== '通った') fail(`テスト用アカウント ${r[ec]}: 確かめが「${r[ac]}」`);
        else if (!rs.some((x) => title(x) === `${r[ec]} でログインする` && x.status === 'passed')) fail(`テスト用アカウント ${r[ec]}: 確かめが「通った」で、合格した「${r[ec]} でログインする」のテストが report にない`);
      }
    }
    const di = col(need, 'ID');
    const dc = col(need, '確かめ');
    if (di < 0 || dc < 0) return;
    for (const r of need.rows) {
      if (r[dc] !== '通った') { fail(`要るデータ ${r[di]}: 確かめが「${r[dc]}」`); continue; }
      for (const id of splitIds(r[di])) {
        const mine = rs.filter((x) => (x.titlePath ?? [])[0] === `[準備] ${stage}-${id}`);
        if (mine.length === 0 || !mine.every((x) => x.status === 'passed') || !mine.some((x) => EVIDENCE.includes(title(x)))) fail(`要るデータ ${id}: 確かめが「通った」で、群「[準備] ${stage}-${id}」に、すべて合格し「${EVIDENCE.join('」か「')}」を持つテストがない`);
      }
    }
  }],
  // 関門 9: .env.local の 6 文字以上の値が、コードと md にない。値は出さず、ファイルの名前と種類の数だけを出す。
  ['秘密の値', () => {
    const vals = read('.env.local').split('\n')
      .map((l) => l.match(/^\s*[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/)?.[1]?.trim().replace(/^(['"])(.*)\1$/, '$2'))
      .filter((v) => v && v.length >= 6);
    if (vals.length === 0) fail('.env.local に、6 文字以上の値がない');
    const mds = fs.readdirSync('.').filter((n) => n.endsWith('.md'));
    for (const f of walk(['tests', 'prep', 'services', 'e2e.config.ts', ...mds])) {
      let s;
      try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const n = vals.filter((v) => s.includes(v)).length;
      if (n > 0) fail(`${f.split(path.sep).join('/')}: 秘密の値が ${n} 種類ある`);
    }
  }],
  // 関門 10: tests/ に、名前が「試し-」で始まるファイルがない。
  ['試しのファイル', () => {
    for (const f of list('tests').filter((n) => n.startsWith('試し-'))) fail(`tests/${f}: 試しのファイルが残っている`);
  }],
  // 関門 11: setting-up-e2e-testing の確かめ urls と同じ確かめ。tests/、prep/、services/、.e2e/try-files/ の中の、node_modules と sessions も含めた
  // コードの拡張子のすべてのファイル(tests/auth.setup.e2e.ts を除く)の、画面を開く呼び出しと読む部品のパスを checkOpenUrls で確かめる。
  ['URL で開く', () => {
    const t = table(MD, '-');
    const ic = col(t, 'ID');
    const pc = col(t, '前提条件');
    const s = table(GUIDE, '画面の一覧とたどり方');
    const nc = col(s, '画面');
    const uc = col(s, 'URL');
    if (ic < 0 || pc < 0 || nc < 0 || uc < 0) return;
    const auth = path.join('tests', 'auth.setup.e2e.ts');
    const files = walk(URL_ROOTS.map((r) => path.join(...r.split('/'))), null)
      .filter((f) => CODE_EXT.test(f) && path.normalize(f) !== auth)
      .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
    const loginUrl = fs.existsSync(auth) ? loginUrlFrom(read(auth)) : null;
    const cases = t.rows.map((r) => ({ id: r[ic], pre: r[pc] ?? '' }));
    const screens = s.rows.map((r) => ({ name: r[nc], url: r[uc] ?? '' }));
    checkOpenUrls({ stage, cases, screens, files, loginUrl }).forEach(fail);
  }],
];

// 関門を順にすべて流し、関門ごとの終了コードを決める。出力は、終わりにまとめて出す。
const lines = [];
const codes = [];
let reason = '';
for (const [name, gate] of GATES) {
  errors = [];
  let code;
  try { gate(); code = errors.length > 0 ? 1 : 0; } catch (e) {
    code = 2;
    errors.push(e.message);
    if (!reason) reason = `関門 ${name}: ${e.message}`;
  }
  lines.push(...errors, `関門 ${name}: 終了コード ${code}`);
  codes.push(code);
}
const total = codes.includes(2) ? 2 : codes.includes(1) ? 1 : 0;
if (total === 2) console.log(`呼び出しの誤りか読むファイルがない: ${reason}`);
for (const l of lines) console.log(l);
process.exit(total);
