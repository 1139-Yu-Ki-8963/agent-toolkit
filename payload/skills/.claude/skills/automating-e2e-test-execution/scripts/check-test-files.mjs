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

// フォルダの下のファイルを集める。依存のフォルダとログインの状態のフォルダは読まない。
function walk(roots) {
  const out = [];
  const go = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) { if (!SKIP.test(p)) for (const n of fs.readdirSync(p)) go(path.join(p, n)); }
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
// 読むファイルの拡張子。
const CODE_EXT = /\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;

// コメントを空白に置き換える。行の番号が変わらないように改行を残し、文字列の中は変えない。
function blankComments(s) {
  let out = '';
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      out += c;
      if (c === '\\') { out += s[i + 1] ?? ''; i++; } else if (c === q) q = '';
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

// 画面を開く呼び出し(受け手の名前によらない .open と .goto、['open'] と ['goto']、前に . のない open( と goto()を集める。
// 戻り値: { at, line, url, raw } の配列。url は、第 1 引数が文字列のリテラルのときだけ持ち、${…} を \u0000 に置き換えた字とする。それ以外は null。
function findOpenCalls(text) {
  const s = blankComments(text);
  const out = [];
  const re = /\.\s*(?:open|goto)\b|\[\s*(['"`])(?:open|goto)\1\s*\]|(?<![.\w$])(?:open|goto)(?=\s*\()/g;
  let m;
  while ((m = re.exec(s))) {
    const line = s.slice(0, m.index).split('\n').length;
    let at = m.index + m[0].length;
    while (/\s/.test(s[at] ?? '')) at++;
    if (s[at] !== '(') { out.push({ at: m.index, line, url: null, raw: text.split('\n')[line - 1].trim() }); continue; }
    at++;
    while (/\s/.test(s[at] ?? '')) at++;
    const q = s[at];
    let end = -1;
    if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
    const next = end < 0 ? '' : s.slice(end + 1).trimStart()[0];
    if (end < 0 || (next !== ',' && next !== ')')) { out.push({ at: m.index, line, url: null, raw: s.slice(at).split(/[)\n]/)[0].trim() }); continue; }
    const lit = s.slice(at + 1, end);
    out.push({ at: m.index, line, url: q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit, raw: lit });
  }
  return out;
}

// tests/auth.setup.e2e.ts の最初の、文字列のリテラルを開く呼び出しの URL(ログインの画面)を返す。ないときは null。
const loginUrlFrom = (text) => findOpenCalls(text).find((c) => c.url !== null)?.url ?? null;

// URL の origin を外し、# と ? で分け、クエリの「キー=値」をキーの順に並べた字にする。
function normalizeUrl(u) {
  const bare = u.trim().replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '') || '/';
  const [base, ...hash] = bare.split('#');
  const [p, ...q] = base.split('?');
  const query = q.join('?').split('&').filter(Boolean).sort((x, y) => (x.split('=')[0] < y.split('=')[0] ? -1 : x.split('=')[0] > y.split('=')[0] ? 1 : 0)).join('&');
  return p + (query ? `?${query}` : '') + (hash.length > 0 ? `#${hash.join('#')}` : '');
}

// 型(値の入る区切りを :<名前> で書いた URL)に、開く URL(${…} を \u0000 にした字)が当たるかを見る。クエリも比べる。
function urlMatches(pattern, url) {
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

// テストのファイルと準備の部品の、画面を開く呼び出しを確かめる。
// 引数: stage は工程の語。cases は写しの行の { id, pre }(pre は列「前提条件」の字)。screens は手引きの表「画面の一覧とたどり方」の行の { name, url }。
// files は { path, text } の配列(path は e2e のフォルダからの / で区切ったパス。tests/auth.setup.e2e.ts は入れない)。loginUrl は loginUrlFrom の値か null。
// 戻り値: 違反の行(「<ファイル>:<行>: <URL かリテラルでない引数の字>(<開いてよい URL>)」と、URL を決められない ID の行)の配列。
function checkOpenUrls({ stage, cases, screens, files, loginUrl }) {
  const { urls, errors } = startUrls(cases, screens);
  const out = [...errors];
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ids = cases.map((c) => c.id);
  const all = [...new Set([...urls.values()].flat())];
  const alt = [...ids].sort((a, b) => b.length - a.length).map(esc).join('|');
  const byName = new RegExp(`^(?:試し|${esc(stage)})-(${alt})\\.e2e\\.[a-z]+$`, 'u');
  const inText = new RegExp(`${esc(stage)}-(${alt})(?![\\w-])`, 'gu');
  const list = (us) => (us.length > 0 ? us.join('、') : 'なし');
  for (const f of files) {
    const s = blankComments(f.text);
    const own = ids.length > 0 ? f.path.split('/').pop().match(byName)?.[1] : undefined;
    const shared = /^tests\/fixtures\.[a-z]+$/.test(f.path) || /^(prep|services)\//.test(f.path);
    const marks = own || shared || ids.length === 0 ? [] : [...s.matchAll(inText)].map((m) => ({ at: m.index, id: m[1] }));
    for (const c of findOpenCalls(f.text)) {
      const id = own ?? marks.filter((x) => x.at < c.at).pop()?.id;
      const allowed = id ? urls.get(id) ?? [] : shared ? all : null;
      const relogin = allowed !== null && loginUrl !== null && /\b(clearState|credentials\.user)\s*\(/.test(s.slice(0, c.at));
      if (c.url !== null && allowed !== null && (allowed.some((p) => urlMatches(p, c.url)) || (relogin && urlMatches(loginUrl, c.url)))) continue;
      const note = id ? `${id} が開いてよい URL: ${list(allowed)}` : shared ? `共有の部品が開いてよい URL: ${list(all)}` : 'tests/ の部品は URL を開かない';
      out.push(`${f.path}:${c.line}: ${c.raw}(${note})`);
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
// expect の文(expect( から、括弧の外の ; か、括弧の外で . で続かない改行まで)を、{ line, text } の配列で返す。
function expectStatements(code) {
  const s = blankComments(code);
  const out = [];
  const re = /\bexpect\s*(?:\.\s*\w+\s*)?\(/g;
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
// expect の文の照合値(マッチャーの引数と、expect の中の getByText の引数)の、文字列のリテラルを返す。数と正規表現と変数は返さない。
function checkedLiterals(stmt) {
  const lits = (x) => [...x.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2]);
  const args = (re) => [...stmt.matchAll(re)].map((m) => {
    let depth = 1;
    let k = m.index + m[0].length;
    for (; k < stmt.length && depth > 0; k++) { if (stmt[k] === '(') depth++; else if (stmt[k] === ')') depth--; }
    return stmt.slice(m.index + m[0].length, k - 1);
  });
  return [...args(/\.\s*to[A-Z]\w*\s*\(/g), ...args(/\bgetByText\s*\(/g)].flatMap(lits).filter((v) => v !== '');
}

// tests/<工程>-*.e2e.ts が 1 つ以上あり、すべてが expect( を持つ。
const files = fs.readdirSync('tests').filter((f) => f.startsWith(`${stage}-`) && f.endsWith('.e2e.ts'));
if (files.length === 0) fail(`tests/${stage}-*.e2e.ts がない`);
for (const f of files) if (!/\bexpect\s*\(/.test(read(path.join('tests', f)))) fail(`tests/${f}: expect がない`);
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

// tests/、prep/、services/ のコードのファイル(tests/auth.setup.e2e.ts を除く)の、画面を開く呼び出しを checkOpenUrls で確かめる。
const auth = path.join('tests', 'auth.setup.e2e.ts');
const opens = walk(['tests', 'prep', 'services'])
  .filter((f) => CODE_EXT.test(f) && path.normalize(f) !== auth)
  .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
const loginUrl = fs.existsSync(auth) ? loginUrlFrom(read(auth)) : null;
checkOpenUrls({ stage, cases: rows.map((r) => ({ id: r.ID, pre: r['前提条件'] })), screens, files: opens, loginUrl }).forEach(fail);

// テストのファイルの確かめる文が、テストケースの期待結果のままかを確かめる。
// 照合値の文字列のリテラルは、その行の期待結果、準備、前提条件の文か、手引きの「終わったことが分かる値」、突き合わせの「埋めた値」、手引きの画面の URL の中にある。
const waits = guideTs.flatMap((t) => objs(t).map((r) => r['終わったことが分かる値'] ?? '')).filter((v) => v && v !== 'なし');
const MATCH = `突き合わせ-${stage}.md`;
const filled = fs.existsSync(MATCH) ? objs(tables(read(MATCH)).find((x) => x.head === '仮に決めた点ごとの扱い')).map((r) => r['埋めた値'] ?? '') : [];
const extra = [...waits, ...filled, ...screens.map((x) => x.url.replace(/`/g, ''))];
for (const f of files) {
  const id = f.slice(stage.length + 1, -'.e2e.ts'.length);
  const row = rows.find((r) => r.ID === id);
  if (!row) continue;
  const text = read(path.join('tests', f));
  const allowedText = [row['期待結果'], row['準備'] ?? '', row['前提条件'], ...extra].join('\n');
  for (const st of expectStatements(text)) {
    for (const v of checkedLiterals(st.text)) if (!allowedText.includes(v)) fail(`tests/${f}:${st.line}: 確かめる文の値「${v}」が、${id} の期待結果の文にない`);
  }
  // 期待結果の番号ごとに、注記「// 期待結果 <番号>. <期待結果の文>」があり、次の注記までに expect の文がある。
  const lines = text.split('\n');
  for (const it of expectedItems(row['期待結果'])) {
    const at = lines.findIndex((l) => l.trim() === `// 期待結果 ${it.n}. ${it.text}`);
    if (at < 0) { fail(`tests/${f}: 注記「// 期待結果 ${it.n}. ${it.text}」がない`); continue; }
    let k = at + 1;
    let found = false;
    for (; k < lines.length && !/^\s*\/\/ (期待結果 )?\d+\. /.test(lines[k]); k++) if (/\bexpect\s*(?:\.\s*\w+\s*)?\(/.test(lines[k])) found = true;
    if (!found) fail(`tests/${f}:${at + 1}: 期待結果 ${it.n} の注記のあとに、expect の文がない`);
  }
}

for (const e of errors) console.log(e);
console.log(errors.length > 0 ? `問題あり: 静的な確かめ ${errors.length} 件` : '問題なし: 静的な確かめ');
process.exit(errors.length > 0 ? 1 : 0);
