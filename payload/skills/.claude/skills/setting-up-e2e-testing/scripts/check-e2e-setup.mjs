#!/usr/bin/env node
// テスト準備の関門を確かめる(step 9-1)。秘密の値は出さない(secrets は、ファイルの名前と種類の数だけを出す)。
// 使い方: node check-e2e-setup.mjs <e2e のフォルダ> <確かめの名前> [引数...]
// 確かめの名前: table、report、prep、link、accounts、urls、counts、secrets、pins、telemetry、tryfiles。
// 終了コード: 0 は合格、1 は不合格、2 は呼び出しの誤りか、読むファイルがない(counts は、counts.json がないときも 1)。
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
  // link <写しの md> <突き合わせ>: つながる前の行が「なし」の行は、つながりが「なし」。ほかの行は「合う」か「合わない」。
  // 「合わない」の行は、突き合わせの表「テストケースの修正の提案」に、同じ ID の行を持つ。
  link() {
    const [md, match] = args;
    if (!md || !match) usage('link <写しの md> <突き合わせ>');
    const a = table(md, '-');
    const b = table(match, '-');
    const prev = col(a, 'つながる前の行');
    const ln = col(b, 'つながり');
    const bid = col(b, 'ID');
    if (prev < 0 || ln < 0 || bid < 0) return;
    const p = tables(read(match)).find((x) => x.head === 'テストケースの修正の提案');
    const pid = p ? p.cols.indexOf('ID') : -1;
    for (const r of a.rows) {
      const row = b.rows.find((x) => x[bid] === r[0]);
      if (!row) { fail(`${r[0]}: 突き合わせの行がない`); continue; }
      const ok = r[prev] === 'なし' ? row[ln] === 'なし' : /^(合う|合わない)$/.test(row[ln]);
      if (!ok) fail(`${r[0]}: つながる前の行が「${r[prev]}」で、つながりが「${row[ln]}」`);
      if (row[ln] === '合わない' && !(pid >= 0 && p.rows.some((x) => x[pid] === r[0]))) fail(`${r[0]}: つながりが「合わない」で、表「テストケースの修正の提案」にこの ID の行がない`);
    }
  },
  // accounts <写しの md> <手引き>: 前提条件の「だれ:」の呼び名のすべてが、手引きの表「テスト用アカウント」の列「テストケースでの呼び名」にある。
  accounts() {
    const [md, guide] = args;
    if (!md || !guide) usage('accounts <写しの md> <手引き>');
    const who = new Set(values(table(md, '-'), '前提条件')
      .flatMap((v) => (v.match(/だれ: ([^。]+)。/)?.[1] ?? '').split('、'))
      .map((s) => s.trim())
      .filter((s) => s !== '' && s !== 'ログインしていない'));
    const have = new Set(values(table(guide, 'テスト用アカウント'), 'テストケースでの呼び名'));
    for (const n of who) if (!have.has(n)) fail(`前提条件の呼び名「${n}」が、手引きの表「テスト用アカウント」の列「テストケースでの呼び名」にない`);
  },
  // urls <手引き>: tests/、prep/、services/、.e2e/try-files/ の .ts(tests/auth.setup.e2e.ts を除く)の app.open( と goto( の第 1 引数が、
  // 手引きの表「画面の一覧とたどり方」で列「URL で開いてよい」が「はい」の行の列「URL」の型のどれかに当たる。
  urls() {
    const [guide] = args;
    if (!guide) usage('urls <手引き>');
    const t = table(guide, '画面の一覧とたどり方');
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
      const re = /(?:\bapp\.open|\bgoto)\s*\(\s*/g;
      let m;
      while ((m = re.exec(s))) {
        const at = m.index + m[0].length;
        const line = s.slice(0, m.index).split('\n').length;
        const q = s[at];
        let end = -1;
        if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
        const rest = end < 0 ? '' : s.slice(end + 1).trimStart()[0];
        if (end < 0 || (rest !== ',' && rest !== ')')) { fail(`${f}:${line}: ${s.slice(at).split(/[)\n]/)[0].trim()}`); continue; }
        const lit = s.slice(at + 1, end);
        const url = (q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit).split('?')[0];
        if (!pats.some((p) => p.test(url))) fail(`${f}:${line}: ${lit}`);
      }
    }
  },
  // counts <counts.json>: before と after の表の集まりが同じで、表ごとの数が同じ。ファイルがないときも不合格にする。
  counts() {
    const [file] = args;
    if (!file) usage('counts <counts.json>');
    let j;
    try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { fail(`${file}: 読めないか、JSON でない`); return; }
    const b = j.before ?? {};
    const a = j.after ?? {};
    if (Object.keys(b).length === 0) fail(`${file}: before に表がない`);
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) if (b[k] !== a[k]) fail(`${k}: 前 ${b[k] ?? 'なし'}、後 ${a[k] ?? 'なし'}`);
  },
  // secrets: .env.local の 6 文字以上の値を、コードと md から探す。
  secrets() {
    const vals = read('.env.local').split('\n')
      .map((l) => l.match(/^\s*[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/)?.[1]?.trim().replace(/^(['"])(.*)\1$/, '$2'))
      .filter((v) => v && v.length >= 6);
    if (vals.length === 0) fail('.env.local に、6 文字以上の値がない');
    const mds = ['.', 'テストケース'].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d) : []).filter((n) => n.endsWith('.md')).map((n) => path.join(d, n)));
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
};

if (!COMMANDS[cmd]) usage(`確かめの名前は ${Object.keys(COMMANDS).join('、')} のどれか`);
COMMANDS[cmd]();
for (const e of errors) console.log(e);
console.log(errors.length > 0 ? `問題あり: ${cmd} ${errors.length} 件` : `問題なし: ${cmd}`);
process.exit(errors.length > 0 ? 1 : 0);
