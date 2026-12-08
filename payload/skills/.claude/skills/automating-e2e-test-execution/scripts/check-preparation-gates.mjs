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
  // 関門 5: テストデータの計画の行がテストケースの md と 1 行ずつ同じで、消し方が「残る」を持たず、準備の流しと群「[準備] <工程>-<ID>」が合格し、
  // 試しを全件流す流しの前と後の、アプリが書く表の件数が同じ。
  ['計画と prep', () => {
    const plan = table(PLAN, '-');
    checkTable(plan, PLAN, ['ID', table(MD, '-'), 'ID'], { 作るデータ: '.', 消し方: '^(?!.*残る).+$', 読むデータ: '.', fixture: '.' });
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
    const b = j.before ?? {};
    const a = j.after ?? {};
    if (Object.keys(b).length === 0) fail(`${COUNTS}: before に表がない`);
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) if (b[k] !== a[k]) fail(`${COUNTS}: ${k}: 前 ${b[k] ?? 'なし'}、後 ${a[k] ?? 'なし'}`);
  }],
  // 関門 6: 突き合わせのすべての行が種類と扱いを持ち、すべての仮に決めた点が埋めた値を持ち、表「テストケースの修正の提案」が決まった列を持つ。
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
  // 関門 8: 前提条件の「だれ:」の呼び名のすべてが、手引きの表「テスト用アカウント」の列「テストケースでの呼び名」にあり、
  // 手引きの表「テスト用アカウント」と表「要るデータ」の列「確かめ」が、すべて「通った」。
  ['アカウント', () => {
    const who = new Set(values(table(MD, '-'), '前提条件')
      .flatMap((v) => (v.match(/だれ: ([^。]+)。/)?.[1] ?? '').split('、'))
      .map((s) => s.trim())
      .filter((s) => s !== '' && s !== 'ログインしていない'));
    const acc = table(GUIDE, 'テスト用アカウント');
    const have = new Set(values(acc, 'テストケースでの呼び名'));
    for (const n of who) if (!have.has(n)) fail(`前提条件の呼び名「${n}」が、手引きの表「テスト用アカウント」の列「テストケースでの呼び名」にない`);
    checkTable(acc, `${GUIDE} のテスト用アカウント`, null, { 確かめ: '^通った$' }, true);
    checkTable(table(GUIDE, '要るデータ'), `${GUIDE} の要るデータ`, null, { 確かめ: '^通った$' }, true);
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
  // 関門 11: tests/、prep/、services/、.e2e/try-files/ の .ts(tests/auth.setup.e2e.ts を除く)の app.open( と goto( の第 1 引数が、
  // 手引きの表「画面の一覧とたどり方」で列「URL で開いてよい」が「はい」の行の列「URL」の型のどれかに当たる。
  ['URL で開く', () => {
    const t = table(GUIDE, '画面の一覧とたどり方');
    const uc = col(t, 'URL');
    const oc = col(t, 'URL で開いてよい');
    if (uc < 0 || oc < 0) return;
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pats = t.rows.filter((r) => r[oc] === 'はい').map((r) => r[uc].replace(/`/g, '').split('?')[0].trim())
      .map((u) => new RegExp(`^${u.split(/(:[A-Za-z_][A-Za-z0-9_]*)/).map((x, i) => (i % 2 ? '[^/]+' : esc(x))).join('')}$`, 'u'));
    const files = walk(['tests', 'prep', 'services', path.join('.e2e', 'try-files')])
      .filter((f) => f.endsWith('.ts') && path.normalize(f) !== path.join('tests', 'auth.setup.e2e.ts'));
    for (const f of files) {
      const s = read(f);
      const shown = f.split(path.sep).join('/');
      const re = /(?:\bapp\.open|\bgoto)\s*\(\s*/g;
      let m;
      while ((m = re.exec(s))) {
        const at = m.index + m[0].length;
        const line = s.slice(0, m.index).split('\n').length;
        const q = s[at];
        let end = -1;
        if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
        const rest = end < 0 ? '' : s.slice(end + 1).trimStart()[0];
        if (end < 0 || (rest !== ',' && rest !== ')')) { fail(`${shown}:${line}: ${s.slice(at).split(/[)\n]/)[0].trim()}`); continue; }
        const lit = s.slice(at + 1, end);
        const url = (q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit).split('?')[0];
        if (!pats.some((p) => p.test(url))) fail(`${shown}:${line}: ${lit}`);
      }
    }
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
