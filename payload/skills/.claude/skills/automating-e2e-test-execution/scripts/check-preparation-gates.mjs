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
const MD = `テストケース/テストケース-${stage}.md`;
const PLAN = `テストデータの計画-${stage}.md`;
const MATCH = `突き合わせ-${stage}.md`;
const GUIDE = '手引き.md';
const PROPOSAL = 'テストケースの修正の提案';
const COUNTS = 'results/try/counts.json';
class Unreadable extends Error {}
let errors = [];
const fail = (m) => errors.push(m);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { throw new Unreadable(`読めない: ${p}(${e.code})`); } };
const readJson = (p) => { const s = read(p); try { return JSON.parse(s); } catch { throw new Unreadable(`JSON の形でない: ${p}`); } };
const list = (d) => { try { return fs.readdirSync(d); } catch (e) { throw new Unreadable(`読めない: ${d}(${e.code})`); } };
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

// 写しの前提条件から、呼び名ごとの ID と、「データ:」の文(末尾の「。」を除く)ごとの ID を集める。
function needsOf() {
  const t = table(MD, '-');
  const ic = col(t, 'ID');
  const pc = col(t, '前提条件');
  const who = new Map();
  const data = new Map();
  const add = (m, k, id) => m.set(k, [...new Set([...(m.get(k) ?? []), id])]);
  if (ic < 0 || pc < 0) return { who, data };
  for (const r of t.rows) {
    const pre = r[pc] ?? '';
    for (const n of (pre.match(/だれ: ([^。]+)。/)?.[1] ?? '').split('、').map((s) => s.trim())) if (n && n !== 'ログインしていない') add(who, n, r[ic]);
    const d = pre.match(/データ: (.+)。\s*$/)?.[1]?.trim();
    if (d && d !== 'なし') add(data, d, r[ic]);
  }
  return { who, data };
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
  // 試しを全件流す流しの前と後の、DB のカタログから取った表ごとの件数が同じ。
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
    let j;
    try { j = JSON.parse(fs.readFileSync(COUNTS, 'utf8')); } catch { fail(`${COUNTS}: 読めないか、JSON でない`); return; }
    const tb = Array.isArray(j.tables) ? j.tables : [];
    const b = j.before ?? {};
    const a = j.after ?? {};
    if (tb.length === 0) fail(`${COUNTS}: tables に表がない`);
    for (const k of tb) for (const [name, x] of [['before', b], ['after', a]]) if (!(k in x)) fail(`${COUNTS}: ${k}: 表の一覧にあり、${name} にない`);
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (!tb.includes(k)) fail(`${COUNTS}: ${k}: before か after にあり、表の一覧にない`);
      else if (k in b && k in a && b[k] !== a[k]) fail(`${COUNTS}: ${k}: 前 ${b[k]}、後 ${a[k]}`);
    }
  }],
  // 関門 6: 突き合わせのすべての行が種類と扱いを持ち、すべての仮に決めた点が埋めた値を持ち、表「テストケースの修正の提案」が決まった列を持つ。
  // このスキルは、人が setting-up-e2e-testing のあとに列「承認」を書いてから流すので、確かめ proposals(承認が空か前の写しと同じ)は流さず、
  // 承認が空か「する」か「しない」であることを確かめる。
  ['突き合わせ', () => {
    checkTable(table(MATCH, '-'), MATCH, ['ID', table(MD, '-'), 'ID'], {
      種類: '^(一致|埋める|できない|不一致)(、(埋める|できない|不一致))*$',
      扱い: '^期待結果のまま書く$',
      アプリの実際: '.',
      不具合の候補: '^(はい|いいえ)$',
      根拠: '.',
    });
    checkTable(table(MATCH, '仮に決めた点ごとの扱い'), `${MATCH} の仮に決めた点ごとの扱い`, ['番号', table(MD, '仮に決めた点'), '番号'], { 埋めた値: '.', 確かめた場所: '.' });
    checkTable(table(MATCH, PROPOSAL), `${MATCH} の${PROPOSAL}`, null, { ID: '.', 元の文: '.', 直す案: '.', 根拠: '.', 承認: '^(する|しない)?$' }, true);
  }],
  // 関門 7: つながる前の行が「なし」の行はつながりが「なし」で、ほかの行は「合う」か「合わない」。
  // 「合わない」の行は、突き合わせの表「テストケースの修正の提案」に、同じ ID の行を持つ。
  ['つながり', () => {
    const a = table(MD, '-');
    const b = table(MATCH, '-');
    const prev = col(a, 'つながる前の行');
    const ln = col(b, 'つながり');
    const bid = col(b, 'ID');
    if (prev < 0 || ln < 0 || bid < 0) return;
    const p = tables(read(MATCH)).find((x) => x.head === PROPOSAL);
    const pid = p ? p.cols.indexOf('ID') : -1;
    for (const r of a.rows) {
      const row = b.rows.find((x) => x[bid] === r[0]);
      if (!row) { fail(`${r[0]}: 突き合わせの行がない`); continue; }
      const ok = r[prev] === 'なし' ? row[ln] === 'なし' : /^(合う|合わない)$/.test(row[ln]);
      if (!ok) fail(`${r[0]}: つながる前の行が「${r[prev]}」で、つながりが「${row[ln]}」`);
      if (row[ln] === '合わない' && !(pid >= 0 && p.rows.some((x) => x[pid] === r[0]))) fail(`${r[0]}: つながりが「合わない」で、表「${PROPOSAL}」にこの ID の行がない`);
    }
    checkTable(b, MATCH, null, { つながり: '^(合う|なし|合わない)$' });
  }],
  // 関門 8: setting-up-e2e-testing の確かめ accounts、needs、verified と同じ確かめ。
  // accounts: 写しの ID ごと、前提条件の「だれ:」の呼び名ごとに、手引きの表「テスト用アカウント」で列「使う ID」にその ID を持つ行が 1 行だけあり、
  // e2e の名前と、呼び名と所属の組は、行ごとに違う。
  // needs: 手引きの表「テスト用アカウント」と表「要るデータ」が、写しの前提条件から作った呼び名ごとの ID と「データ:」の文ごとの ID と同じ。
  // verified: 列「確かめ」がすべて「通った」で、行ごとに根拠のテスト(ログインの setup か、群「[準備] <工程>-<ID>」)が合格している。
  ['アカウント', () => {
    const { who, data } = needsOf();
    const acc = table(GUIDE, 'テスト用アカウント');
    const [nc, ic, ec, gc] = ['テストケースでの呼び名', '使う ID', 'e2e の名前', '所属'].map((n) => col(acc, n));
    if (nc >= 0 && ic >= 0 && ec >= 0 && gc >= 0) {
      for (const [name, ids] of who) {
        for (const id of ids) {
          const n = acc.rows.filter((r) => r[nc] === name && splitIds(r[ic]).includes(id)).length;
          if (n !== 1) fail(`${id}: 呼び名「${name}」で、列「使う ID」にこの ID を持つ行が ${n} 行ある(1 行のはず)`);
        }
      }
      for (const [label, key] of [['e2e の名前', (r) => r[ec]], ['呼び名と所属の組', (r) => `${r[nc]}、${r[gc]}`]]) {
        const seen = new Set();
        for (const r of acc.rows) { if (seen.has(key(r))) fail(`${label}「${key(r)}」の行が 2 行以上ある`); seen.add(key(r)); }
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
        if (rows.length === 0) fail(`${label}「${k}」の行がない(写しの ${exp.join('、')} が使う)`);
        else if (one && rows.length > 1) fail(`${label}「${k}」の行が ${rows.length} 行ある(1 行のはず)`);
        else if (!same(got, exp)) fail(`${label}「${k}」の列「${idCol}」が ${got.join('、') || '空'} で、写しから作った ${exp.join('、')} と違う`);
      }
      for (const r of t.rows) if (!want.has(r[kc])) fail(`${label}「${r[kc]}」は、写しの前提条件にない`);
    };
    check('呼び名', acc, 'テストケースでの呼び名', '使う ID', who, false);
    check('要るデータの条件', need, '条件', 'ID', data, true);
    const rs = results(['results/setup/report.json', 'results/prep/report.json']);
    const title = (x) => (x.titlePath ?? [])[(x.titlePath ?? []).length - 1];
    const EVIDENCE = ['手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める'];
    const an = col(acc, '名前');
    const ac = col(acc, '確かめ');
    if (an >= 0 && ac >= 0) {
      for (const r of acc.rows) {
        if (r[ac] !== '通った') fail(`テスト用アカウント ${r[an]}: 確かめが「${r[ac]}」`);
        else if (!rs.some((x) => title(x) === `${r[an]} でログインする` && x.status === 'passed')) fail(`テスト用アカウント ${r[an]}: 確かめが「通った」で、合格した「${r[an]} でログインする」のテストが report にない`);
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
    const mds = ['.', 'テストケース'].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d) : []).filter((n) => n.endsWith('.md')).map((n) => path.join(d, n)));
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
  // 関門 11: setting-up-e2e-testing の確かめ urls と同じ確かめ。tests/、prep/、services/、.e2e/try-files/ のコードのファイル
  // (tests/auth.setup.e2e.ts を除く)の、画面を開く呼び出しを checkOpenUrls で確かめる。
  ['URL で開く', () => {
    const t = table(MD, '-');
    const ic = col(t, 'ID');
    const pc = col(t, '前提条件');
    const s = table(GUIDE, '画面の一覧とたどり方');
    const nc = col(s, '画面');
    const uc = col(s, 'URL');
    if (ic < 0 || pc < 0 || nc < 0 || uc < 0) return;
    const auth = path.join('tests', 'auth.setup.e2e.ts');
    const files = walk(['tests', 'prep', 'services', path.join('.e2e', 'try-files')])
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
