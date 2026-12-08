#!/usr/bin/env node
// テストのファイルを静的に確かめる(step 3-7)。カレントのフォルダは <e2e のフォルダ>。
// 使い方: node check-test-files.mjs <工程>
// 終了コード: 0 は合格、1 は違反あり、2 は呼び出しの誤りか、読むファイルがない。
import fs from 'node:fs';
import path from 'node:path';

const [stage] = process.argv.slice(2);
const errors = [];
const fail = (m) => errors.push(m);
const usage = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!stage) usage('check-test-files.mjs <工程>');
if (!fs.existsSync('tests')) usage('フォルダがない: tests');
if (!fs.existsSync('e2e.config.ts')) usage('ファイルがない: e2e.config.ts');
if (!fs.existsSync('手引き.md')) usage('ファイルがない: 手引き.md');
const MD = `テストケース/テストケース-${stage}.md`;
if (!fs.existsSync(MD)) usage(`ファイルがない: ${MD}`);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return usage(`読めない: ${p}(${e.code})`); } };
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
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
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
// 表の行を、列の名前を鍵にした組にする。
const objs = (t) => (t ? t.rows.map((r) => Object.fromEntries(t.cols.map((c, k) => [c, r[k] ?? '']))) : []);

// ── URL を開く呼び出しの確かめ。setting-up-e2e-testing の check-e2e-setup.mjs の CODE_EXT から checkOpenUrls までの写し。──
// 読むファイルの拡張子と、読むフォルダ(この中は node_modules と sessions も読む)。
const CODE_EXT = /\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;
const URL_ROOTS = ['tests', 'prep', 'services', '.e2e/try-files'];

// コメントを空白に置き換える。strings が true のときは、文字列の中身も空白にする。字の位置と行の番号が変わらないように、改行を残す。
function blankCode(s, strings = false) {
  let out = '';
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\') { out += strings ? ' '.repeat(Math.min(2, s.length - i)) : c + (s[i + 1] ?? ''); i++; }
      else if (c === q) { q = ''; out += c; }
      else out += strings && c !== '\n' ? ' ' : c;
    } else if (c === "'" || c === '"' || c === '`') {
      q = c;
      out += c;
    } else if (c === '/' && s[i + 1] === '/') {
      while (i < s.length && s[i] !== '\n') { out += ' '; i++; }
      i--;
    } else if (c === '/' && s[i + 1] === '*') {
      const e = s.indexOf('*/', i + 2);
      const j = e < 0 ? s.length : e + 2;
      out += s.slice(i, j).replace(/[^\n]/g, ' ');
      i = j - 1;
    } else out += c;
  }
  return out;
}

// 画面を開く呼び出しを集める。拾う形: 受け手の名前によらない .open、.goto、.navigate、.visit と、その名前の ['…'] の呼び出しと、
// 前に . のない同じ名前の呼び出しと、location.assign(、location.replace(、location.href =、window.location = と document.location =。
// 違反として拾う形: 呼び出しでない参照、分割代入で名前を変えた形({ open: go })、添字が文字列のリテラルでない呼び出し(x[m]()。コメントと文字列の中は拾わない。
// 戻り値: { at, line, url, raw } の配列。url は、第 1 引数(代入は右辺)が文字列のリテラルで、第 2 引数を持たず、${…} の中に引用符と ? と # と & を持たないときだけ、
// ${…} を \u0000 に置き換えた字を持つ。それ以外は null。
function findOpenCalls(text) {
  const s = blankCode(text);
  const bare = blankCode(text, true);
  const lines = text.split('\n');
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const out = [];
  const bad = (i, raw) => out.push({ at: i, line: lineOf(i), url: null, raw });
  const N = 'open|goto|navigate|visit';
  const re = new RegExp(`\\.\\s*(?:${N})\\b|\\[\\s*(['"\`])(?:${N})\\1\\s*\\]|(?<![.\\w$])(?:${N})(?=\\s*\\()|\\blocation\\s*\\.\\s*(?:assign|replace)\\b|\\blocation\\s*\\.\\s*href\\s*=(?![=>])|\\b(?:window|document)\\s*\\.\\s*location\\s*=(?![=>])`, 'g');
  let m;
  while ((m = re.exec(s))) {
    if (bare[m.index] !== s[m.index]) continue;
    const assign = m[0].endsWith('=');
    let at = m.index + m[0].length;
    const skip = () => { while (/\s/.test(s[at] ?? '')) at++; };
    skip();
    if (!assign) {
      if (s[at] !== '(') { bad(m.index, lines[lineOf(m.index) - 1].trim()); continue; }
      at++;
      skip();
    }
    const q = s[at];
    let end = -1;
    if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
    const after = end < 0 ? '' : s.slice(end + 1);
    const closed = assign ? /^[ \t]*([;\n})]|$)/.test(after) : /^\s*\)/.test(after);
    const lit = end < 0 ? '' : s.slice(at + 1, end);
    const holes = q === '`' ? [...lit.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]) : [];
    if (end < 0 || !closed || holes.some((h) => /['"`?#&]/.test(h))) { bad(m.index, s.slice(at).split('\n')[0].replace(/\)\s*;?\s*$/, '').trim()); continue; }
    out.push({ at: m.index, line: lineOf(m.index), url: q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit, raw: lit });
  }
  for (const x of bare.matchAll(new RegExp(`[{,]\\s*(?:${N})\\s*:|\\[\\s*(?!['"\`\\s])[^\\]\\n]*\\]\\s*\\(`, 'g'))) bad(x.index, lines[lineOf(x.index) - 1].trim());
  return out.sort((a, b) => a.at - b.at);
}

// ファイルが読む部品のパス(import と export の from、import(、require()を集める。戻り値: { at, line, spec } の配列。spec は、文字列のリテラルでないときは null。
function findImports(text) {
  const s = blankCode(text);
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const out = [];
  const re = /\b(?:import|export)\b[^;'"`]*?\bfrom\s*(['"])([^'"\n]*)\1|\bimport\s*(['"])([^'"\n]*)\3|\b(?:import|require)\s*\(\s*(?:(['"])([^'"\n]*)\5\s*\)|(?!['"]))/g;
  let m;
  while ((m = re.exec(s))) out.push({ at: m.index, line: lineOf(m.index), spec: m[2] ?? m[4] ?? m[6] ?? null });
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

// 写しの前提条件の「画面:」から、ID ごとの開いてよい URL(0 個か 1 個)を作る。
// 括弧の中が / か origin 付きの URL ならその URL、仮-番号か括弧がないときは、手引きの表を列「画面」の名前で引く。括弧の中の読点のあとの語は読まない。
// 戻り値: { urls: ID から URL の配列への Map, errors: URL を決められない ID の違反の行の配列 }。
function startUrls(cases, screens) {
  const urls = new Map();
  const errors = [];
  const isUrl = (u) => /^(https?:\/\/|\/)/.test(u);
  for (const { id, pre } of cases) {
    const v = pre.match(/画面: ([^。]+)。/)?.[1]?.trim();
    if (!v || v.startsWith('なし')) { urls.set(id, []); continue; }
    const m = v.match(/^(.*?)[((]([^))]*)[))]$/);
    const name = (m ? m[1] : v).trim();
    const inner = m ? m[2].split('、')[0].trim() : '';
    if (isUrl(inner)) { urls.set(id, [inner]); continue; }
    const u = (screens.find((r) => r.name === name)?.url ?? '').replace(/`/g, '').trim();
    if (isUrl(u)) { urls.set(id, [u]); continue; }
    urls.set(id, []);
    errors.push(`${id}: 画面: ${v} の URL を決められない(手引きの表「画面の一覧とたどり方」に、列「画面」が「${name}」で、列「URL」が / で始まる行がない)`);
  }
  return { urls, errors };
}

// テストのファイルと準備の部品の、画面を開く呼び出しと、読む部品のパスを確かめる。
// 引数: stage は工程の語。cases は写しの行の { id, pre }(pre は列「前提条件」の字)。screens は手引きの表「画面の一覧とたどり方」の行の { name, url }。
// files は { path, text } の配列(path は e2e のフォルダからの / で区切ったパス。tests/auth.setup.e2e.ts は入れない)。loginUrl は loginUrlFrom の値か null。
// roots は読むフォルダ(既定は URL_ROOTS)。相対の import の先がこの外なら違反。
// ID の目印は、ファイルの名前(試し-<ID>、<工程>-<ID>)と、tests/準備の確かめ-<工程>.e2e.* の中の describe('[準備] <工程>-<ID>' の呼び出しだけとする。
// ID のある呼び出しは、その ID の「画面:」の URL 1 つと、clearState( か credentials.user( の呼び出しのあとのログインの画面だけを開いてよい。ID のない呼び出しは、すべて違反。
// 戻り値: 違反の行(「<ファイル>:<行>: <URL かリテラルでない引数の字>(<開いてよい URL>)」、読む部品の行、URL を決められない ID の行)の配列。
function checkOpenUrls({ stage, cases, screens, files, loginUrl, roots = URL_ROOTS }) {
  const { urls, errors } = startUrls(cases, screens);
  const out = [...errors];
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ids = cases.map((c) => c.id);
  const alt = [...ids].sort((a, b) => b.length - a.length).map(esc).join('|');
  const byName = new RegExp(`^(?:試し|${esc(stage)})-(${alt})\\.e2e\\.[a-z]+$`, 'u');
  const prepFile = new RegExp(`^tests/準備の確かめ-${esc(stage)}\\.e2e\\.[a-z]+$`, 'u');
  const mark = new RegExp(`\\bdescribe\\s*\\(\\s*(['"\`])\\[準備\\] ${esc(stage)}-(${alt})\\1`, 'gu');
  const list = (us) => (us.length > 0 ? us.join('、') : 'なし');
  const inside = (p) => roots.some((r) => p === r || p.startsWith(`${r}/`));
  for (const f of files) {
    const s = blankCode(f.text);
    const bare = blankCode(f.text, true);
    const own = ids.length > 0 ? f.path.split('/').pop().match(byName)?.[1] : undefined;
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
      if (x.spec === null) { out.push(`${f.path}:${x.line}: ${s.slice(x.at).split('\n')[0].trim()}(読む部品のパスが文字列のリテラルでない)`); continue; }
      if (!x.spec.startsWith('.')) continue;
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(f.path), x.spec));
      if (!inside(to)) out.push(`${f.path}:${x.line}: import ${x.spec}(${roots.join('、')} の外の部品を読まない)`);
    }
  }
  return out;
}
// ── URL を開く呼び出しの確かめ、ここまで ──

// 期待結果の欄を、番号の付いた期待結果の { n, text } の配列にする。外した項目の文から後ろは読まない。
function expectedItems(cell) {
  const body = cell.replace(/<br>/g, ' ').split(/(?:^|\s)外した項目: /)[0];
  return [...body.matchAll(/(?:^|\s)(\d+)\. ([\s\S]*?)(?=\s\d+\. |$)/g)].map((m) => ({ n: m[1], text: m[2].trim() }));
}
const EXPECT = /\bexpect\s*(?:\.\s*(?:soft|poll)\s*)?\(/g;
// expect の文(expect(、expect.soft(、expect.poll( から、括弧の外の ; か、括弧の外で . で続かない改行まで)を、{ line, text } の配列で返す。
function expectStatements(code) {
  const s = blankCode(code);
  const out = [];
  const re = new RegExp(EXPECT.source, 'g');
  let m;
  while ((m = re.exec(s))) {
    let depth = 0;
    let q = '';
    let k = m.index;
    for (; k < s.length; k++) {
      const c = s[k];
      if (q) { if (c === '\\') k++; else if (c === q) q = ''; continue; }
      if (c === "'" || c === '"' || c === '`') { q = c; continue; }
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { depth--; if (depth < 0) break; }
      else if (depth === 0 && c === ';') break;
      else if (depth === 0 && c === '\n' && !/^\s*\./.test(s.slice(k + 1))) break;
    }
    out.push({ line: s.slice(0, m.index).split('\n').length, text: s.slice(m.index, k) });
    re.lastIndex = k;
  }
  return out;
}
// 引数の字を、括弧と文字列と正規表現のリテラルの外の , で分ける。
function splitArgs(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const prev = cur.trimEnd().slice(-1);
    if (c === "'" || c === '"' || c === '`' || (c === '/' && (prev === '' || '(,=:[!&|?{}'.includes(prev)))) {
      let k = i + 1;
      let cls = false;
      for (; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (c === '/' && s[k] === '[') cls = true; else if (c === '/' && s[k] === ']') cls = false; else if (s[k] === c && !cls) break; }
      while (c === '/' && /[a-z]/.test(s[k + 1] ?? '')) k++;
      cur += s.slice(i, k + 1);
      i = k;
      continue;
    }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// 1 つの引数から照合値を集める。文字列、テンプレート(${…} なし)、正規表現のリテラルの中の字、オブジェクトの name の値、配列の要素を vals に、
// 変数、式、${…} を持つテンプレートを vars に入れる。数と true、false、null、undefined と、name のほかのオブジェクトの値は読まない。
function valuesOf(arg, out) {
  const a = arg.trim();
  let m;
  if (a === '') return;
  if ((m = a.match(/^(['"])((?:\\.|(?!\1)[^\\])*)\1$/su))) { out.vals.push(m[2].replace(/\\(.)/g, '$1')); return; }
  if ((m = a.match(/^`((?:\\.|[^`\\])*)`$/su))) { if (m[1].includes('${')) out.vars.push(a); else out.vals.push(m[1].replace(/\\(.)/g, '$1')); return; }
  if ((m = a.match(/^\/((?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\])+)\/[a-z]*$/su))) { out.vals.push(m[1].replace(/^\^/, '').replace(/\$$/, '').replace(/\\(.)/g, '$1')); return; }
  if (/^-?\d[\d_.]*$|^(true|false|null|undefined)$/.test(a)) return;
  if (a.startsWith('{') && a.endsWith('}')) { for (const p of splitArgs(a.slice(1, -1))) { const k = p.match(/^(?:name|(['"])name\1)\s*:\s*([\s\S]+)$/); if (k) valuesOf(k[2], out); } return; }
  if (a.startsWith('[') && a.endsWith(']')) { for (const p of splitArgs(a.slice(1, -1))) valuesOf(p, out); return; }
  out.vars.push(a);
}
// expect の文の照合値を、呼び出しごとに返す。マッチャー(.to<名前>()は引数のすべて、getByText と getByLabel は第 1 引数、getByRole は第 2 引数(名前の文字列か { name })。
// 戻り値: { kind, not, vals, vars } の配列。kind はマッチャーか部品の取り方の名前。not は、.not. を付けたマッチャーのとき true。
function checkedValues(stmt) {
  const out = [];
  const re = /(\.\s*not\s*)?\.\s*(to[A-Z]\w*)\s*\(|\b(getByText|getByLabel|getByRole)\s*\(/g;
  let m;
  while ((m = re.exec(stmt))) {
    let depth = 1;
    let k = m.index + m[0].length;
    for (; k < stmt.length && depth > 0; k++) { if (stmt[k] === '(') depth++; else if (stmt[k] === ')') depth--; }
    const args = splitArgs(stmt.slice(m.index + m[0].length, k - 1));
    const kind = m[2] ?? m[3];
    const use = kind.startsWith('to') ? args : kind === 'getByRole' ? args.slice(1, 2) : args.slice(0, 1);
    const r = { kind, not: Boolean(m[1]), vals: [], vars: [] };
    for (const a of use) valuesOf(a, r);
    out.push(r);
  }
  return out;
}

// tests/<工程>-*.e2e.ts が 1 つ以上あり、すべてが expect( を持つ。
const files = fs.readdirSync('tests').filter((f) => f.startsWith(`${stage}-`) && f.endsWith('.e2e.ts'));
if (files.length === 0) fail(`tests/${stage}-*.e2e.ts がない`);
for (const f of files) if (!new RegExp(EXPECT.source).test(read(path.join('tests', f)))) fail(`tests/${f}: expect がない`);
// コードのファイルが、AI の手順(agent)を使わず、パスワードを文字列で書かない。
const code = walk(['tests', 'prep', 'services', 'e2e.config.ts']).filter((f) => CODE_EXT.test(f));
for (const f of code) {
  const s = read(f);
  const shown = f.split(path.sep).join('/');
  if (/\bagent\s*\.|[{,]\s*agent\s*[,}]/.test(s)) fail(`${shown}: AI の手順(agent)を使っている`);
  if (/password\s*:\s*['"`][^'"`]+['"`]/.test(s)) fail(`${shown}: パスワードを文字列で書いている`);
}
if (/\bagents\s*:/.test(read('e2e.config.ts'))) fail('e2e.config.ts: agents を持つ');

// 写しのテストケースの表と、手引きの表「画面の一覧とたどり方」を読む。
const mdT = tables(read(MD))[0];
if (!mdT || !mdT.cols.includes('ID') || !mdT.cols.includes('前提条件') || !mdT.cols.includes('期待結果')) usage(`${MD} の最初の表に、列「ID」「前提条件」「期待結果」がない`);
const guideTs = tables(read('手引き.md'));
const sc = guideTs.find((x) => x.head === '画面の一覧とたどり方');
if (!sc) usage('手引き.md に、見出し「画面の一覧とたどり方」の下の表がない');
if (!sc.cols.includes('画面') || !sc.cols.includes('URL')) usage('手引き.md: 表「画面の一覧とたどり方」に、列「画面」か「URL」がない');
const rows = objs(mdT);
const screens = objs(sc).map((r) => ({ name: r['画面'], url: r.URL }));

// tests/、prep/、services/ の中の、コードの拡張子のすべてのファイル(tests/auth.setup.e2e.ts を除く。node_modules と sessions も読む)を、checkOpenUrls で確かめる。
// .e2e/try-files/ は読まず、相対の import の先が tests/、prep/、services/ の外なら違反にする。
const ROOTS = ['tests', 'prep', 'services'];
const auth = path.join('tests', 'auth.setup.e2e.ts');
const opens = walk(ROOTS, null)
  .filter((f) => CODE_EXT.test(f) && path.normalize(f) !== auth)
  .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
const loginUrl = fs.existsSync(auth) ? loginUrlFrom(read(auth)) : null;
checkOpenUrls({ stage, cases: rows.map((r) => ({ id: r.ID, pre: r['前提条件'] })), screens, files: opens, loginUrl, roots: ROOTS }).forEach(fail);

// テストのファイルの確かめる文が、テストケースの期待結果のままかを確かめる。
// 照合値は、その行の期待結果、準備、前提条件の中の「」で囲んだ値、期待結果の番号ごとの文、準備と前提条件の欄の全体、準備の「<名前>: <値>」の値、
// その行に当たる、手引きの「終わったことが分かる値」(列「データの種類」がその行の文にある行)と突き合わせの「埋めた値」(その行の文にある仮-番号)と一字一句同じとする。
// 手引きの画面の URL は、toHaveURL の引数にだけ許す。変数で渡す照合値は照らせないので違反にする。
const MATCH = `突き合わせ-${stage}.md`;
const filled = fs.existsSync(MATCH) ? objs(tables(read(MATCH)).find((x) => x.head === '仮に決めた点ごとの扱い')) : [];
const waitRows = guideTs.flatMap((t) => objs(t)).filter((r) => (r['終わったことが分かる値'] ?? '') !== '' && r['終わったことが分かる値'] !== 'なし');
for (const f of files) {
  const id = f.slice(stage.length + 1, -'.e2e.ts'.length);
  const row = rows.find((r) => r.ID === id);
  if (!row) continue;
  const text = read(path.join('tests', f));
  const cellsOfRow = [row['期待結果'], row['準備'] ?? '', row['前提条件']];
  const all = Object.values(row).join('\n');
  const quoted = cellsOfRow.flatMap((c) => [...c.matchAll(/「([^「」]+)」/g)].map((x) => x[1]));
  const items = expectedItems(row['期待結果']).map((x) => x.text);
  const prepVals = (row['準備'] ?? '').split('。').map((x) => x.split(': ').slice(1).join(': ').trim()).filter(Boolean);
  const waits = waitRows.filter((r) => r['データの種類'] && all.includes(r['データの種類'])).map((r) => r['終わったことが分かる値']);
  const fill = filled.filter((r) => r['番号'] && new RegExp(`${r['番号']}(?!\\d)`).test(all)).map((r) => r['埋めた値']);
  const allowed = new Set([...quoted, ...items, ...cellsOfRow.filter(Boolean), ...prepVals, ...waits, ...fill]);
  const fromExpected = new Set([...row['期待結果'].matchAll(/「([^「」]+)」/g)].map((x) => x[1]).concat(items));
  const negative = /ない/.test(row['期待結果']);
  for (const st of expectStatements(text)) {
    const calls = checkedValues(st.text);
    for (const c of calls) {
      for (const v of c.vars) fail(`tests/${f}:${st.line}: 確かめる文の ${c.kind} の照合値「${v}」が変数か式で、${id} の期待結果と照らせない`);
      for (const v of c.vals) {
        const ok = c.kind === 'toHaveURL' ? screens.some((x) => x.url && urlMatches(x.url.replace(/`/g, '').trim(), v)) || allowed.has(v) : allowed.has(v);
        if (!ok) fail(`tests/${f}:${st.line}: 確かめる文の ${c.kind} の値「${v}」が、${id} の期待結果、準備、前提条件の「」の値か欄の値と一字一句同じでない`);
      }
    }
    // .not. のマッチャーの値か、同じ文の getByText の値が期待結果の値なら、期待結果を打ち消している(期待結果が「ない」を持つ行は除く)。
    const negVals = calls.some((c) => c.not) ? calls.filter((c) => c.not || c.kind === 'getByText').flatMap((c) => c.vals) : [];
    if (!negative && negVals.some((v) => fromExpected.has(v))) fail(`tests/${f}:${st.line}: .not. のマッチャーで、${id} の期待結果の値を打ち消している`);
  }
  // 期待結果の番号ごとに、注記「// 期待結果 <番号>. <期待結果の文>」があり、次の注記までに expect の文がある。
  const lines = text.split('\n');
  for (const it of expectedItems(row['期待結果'])) {
    const at = lines.findIndex((l) => l.trim() === `// 期待結果 ${it.n}. ${it.text}`);
    if (at < 0) { fail(`tests/${f}: 注記「// 期待結果 ${it.n}. ${it.text}」がない`); continue; }
    let k = at + 1;
    let found = false;
    for (; k < lines.length && !/^\s*\/\/ (期待結果 )?\d+\. /.test(lines[k]); k++) if (new RegExp(EXPECT.source).test(lines[k])) found = true;
    if (!found) fail(`tests/${f}:${at + 1}: 期待結果 ${it.n} の注記のあとに、expect の文がない`);
  }
}

for (const e of errors) console.log(e);
console.log(errors.length > 0 ? `問題あり: 静的な確かめ ${errors.length} 件` : '問題なし: 静的な確かめ');
process.exit(errors.length > 0 ? 1 : 0);
