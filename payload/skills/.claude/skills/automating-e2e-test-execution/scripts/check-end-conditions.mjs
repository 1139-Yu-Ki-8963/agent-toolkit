#!/usr/bin/env node
// 終わりの条件 10 本を確かめる(step 7-1)。カレントのフォルダは <e2e のフォルダ>。
// 使い方: node check-end-conditions.mjs <工程>
// 条件ごとに、違反の行と「終わりの条件 <名前>: 終了コード <値>」の行を出す。秘密の値は出さない。
// 終了コード: 0 はすべて合格、1 は不合格あり、2 は呼び出しの誤りか、読むファイルがない。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [stage] = process.argv.slice(2);
if (!stage) { console.log('呼び出しの誤り: check-end-conditions.mjs <工程>'); process.exit(2); }
const MD = `テストケース/テストケース-${stage}.md`;
const SORT = `仕分け-${stage}.md`;
const STATIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-test-files.mjs');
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
// ファイルの最初の表を返す。
function firstTable(file) {
  const t = tables(read(file))[0];
  if (!t) throw new Unreadable(`${file} に表がない`);
  return t;
}
function col(t, name) {
  const c = t.cols.indexOf(name);
  if (c < 0) fail(`列「${name}」がない(${t.head || '最初の表'})`);
  return c;
}
const values = (t, name) => { const c = col(t, name); return c < 0 ? [] : t.rows.map((r) => r[c]); };
const results = (files) => files.flatMap((f) => (readJson(f).run?.results ?? []).filter((x) => x.selected));

const idOf = (f) => (typeof f === 'string' && f.startsWith(`tests/${stage}-`) && f.endsWith('.e2e.ts') ? f.slice(`tests/${stage}-`.length, -'.e2e.ts'.length) : null);
const LEFT = /^(コードの誤り|準備の不足|時々落ちる)$/;
const SORTED = /^(アプリの不具合|保留\(テストケースの修正の提案\)|保留\(設計書への質問\))$/;
// 仕分けの列「4 点の点検」の値の形と、4 点とも通った値。
const FOUR = /^操作する人 (通った|外れた|見ていない)、事前データと場面 (通った|外れた|見ていない)、手順のとおり (通った|外れた|見ていない)、確かめる文 (通った|外れた|見ていない)$/;
const PASSED = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
// 仕分けの最初の表の、ID ごとの最後の行の分類を返す。仕分けを読めないときは空を返す(仕分けの条件が 2 を出す)。
function lastClass() {
  let t;
  try { t = tables(fs.readFileSync(SORT, 'utf8'))[0]; } catch { return new Map(); }
  const id = t ? t.cols.indexOf('ID') : -1;
  const c = t ? t.cols.indexOf('分類') : -1;
  return id < 0 || c < 0 ? new Map() : new Map(t.rows.map((r) => [r[id], r[c]]));
}
// 仕分けで、アプリの不具合か保留に分かれた ID。この ID のテストは、落ちても終わりの条件を止めない。
const allowed = () => new Set([...lastClass()].filter(([, c]) => SORTED.test(c ?? '')).map(([id]) => id));

// report.json ごとに、選んだテストのすべてが合格するか、落ちたテストが仕分けでアプリの不具合か保留に分かれ、時々落ちたテストも、止まったテストもない。
function checkReport(files) {
  const ok = allowed();
  for (const file of files) {
    const r = readJson(file).run ?? {};
    const s = r.summary ?? {};
    const bad = (r.results ?? []).filter((x) => x.selected && x.kind === 'test' && x.status !== 'passed');
    const left = bad.filter((x) => !ok.has(idOf(x.file)));
    if (left.length === bad.length) {
      if (r.status !== 'passed') fail(`${file}: run.status が ${r.status}`);
      for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) fail(`${file}: summary.${k} が ${s[k]}`);
      if (!(s.selected > 0) || s.passed !== s.selected) fail(`${file}: summary.passed が ${s.passed}、selected が ${s.selected}`);
    } else {
      for (const k of ['interrupted', 'flaky', 'skipped']) if (s[k] !== 0) fail(`${file}: summary.${k} が ${s[k]}`);
      if (!(s.selected > 0)) fail(`${file}: summary.selected が ${s.selected}`);
      for (const x of left) fail(`${file}: ${x.file} が ${x.status}(仕分けで、アプリの不具合か保留に分かれていない)`);
    }
    if ((r.errors ?? []).length > 0) fail(`${file}: run.errors が ${r.errors.length} 件`);
  }
}
// テストケースの表の行ごとに、テストのファイルが 1 つあり、report の中のそのテストが 1 件で、合格するか仕分けでアプリの不具合か保留に分かれ、
// 表にない行のファイルがない。
function checkRows(reports) {
  const ok = allowed();
  const want = values(firstTable(MD), 'ID');
  const files = list('tests').filter((f) => f.startsWith(`${stage}-`) && f.endsWith('.e2e.ts'));
  const rs = results(reports).filter((x) => x.kind === 'test');
  for (const id of want) {
    const f = `tests/${stage}-${id}.e2e.ts`;
    if (!files.includes(path.basename(f))) { fail(`${id}: ${f} がない`); continue; }
    const mine = rs.filter((x) => x.file === f);
    if (mine.length !== 1) fail(`${id}: report の中の ${f} のテストが ${mine.length} 件(1 件のはず)`);
    else if (mine[0].status !== 'passed' && !ok.has(id)) fail(`${id}: ${mine[0].status}(仕分けで、アプリの不具合か保留に分かれていない)`);
  }
  for (const f of files) { const id = f.slice(stage.length + 1, -'.e2e.ts'.length); if (!want.includes(id)) fail(`tests/${f}: テストケースの md にない行のファイル`); }
}
// 1 ファイルずつ流した結果の report.json(results/single/<工程>-*/report.json)を集める。
function singleReports() {
  const dirs = list('results/single').filter((d) => d.startsWith(`${stage}-`));
  if (dirs.length === 0) throw new Unreadable(`results/single/${stage}-*/report.json がない`);
  return dirs.map((d) => `results/single/${d}/report.json`);
}

const ALL1 = ['results/all-1/report.json'];
const ALL2 = ['results/all-2/report.json'];
const CONDITIONS = [
  ['all-1 の report', () => checkReport(ALL1)],
  ['all-1 の rows', () => checkRows(ALL1)],
  ['all-2 の report', () => checkReport(ALL2)],
  ['all-2 の rows', () => checkRows(ALL2)],
  ['single の report', () => checkReport(singleReports())],
  ['single の rows', () => checkRows(singleReports())],
  // 仕分けの最初の表が、0 行か、すべての行が決まった分類と直したかを持ち、
  // ID ごとの最後の行が、コードの誤り、準備の不足、時々落ちるのまま、全行の流しか 1 ファイルずつの流しで落ちていない。
  ['仕分け', () => {
    const t = firstTable(SORT);
    for (const c of ['ID', '落ちた流し', '原因', '根拠', '直したファイル']) col(t, c);
    const cls = col(t, '分類');
    const done = col(t, '直したか');
    const four = col(t, '4 点の点検');
    const vote = col(t, '判定(はいの数/人数)');
    for (const r of t.rows) {
      const v = r[cls] ?? '';
      if (cls >= 0 && !LEFT.test(v) && !SORTED.test(v)) fail(`${SORT}: ${r[0]}: 分類が「${v}」`);
      else if (cls >= 0 && done >= 0 && r[done] !== (LEFT.test(v) ? 'はい' : '不要')) fail(`${SORT}: ${r[0]}: 分類が「${v}」で、直したかが「${r[done]}」`);
      // 4 点の点検は決まった形か「なし」、判定は「<はいの数>/<人数>」(人数は 2 以上)か「なし」で、アプリの不具合の行は 4 点とも通り、はいが多数。
      const m = String(r[vote] ?? '').match(/^(\d+)\/(\d+)$/);
      if (four >= 0 && r[four] !== 'なし' && !FOUR.test(r[four] ?? '')) fail(`${SORT}: ${r[0]}: 4 点の点検が「${r[four]}」`);
      if (vote >= 0 && r[vote] !== 'なし' && !(m && +m[2] >= 2 && +m[1] <= +m[2])) fail(`${SORT}: ${r[0]}: 判定が「${r[vote]}」`);
      if (v === 'アプリの不具合' && four >= 0 && vote >= 0 && !(r[four] === PASSED && m && 2 * m[1] > +m[2])) fail(`${SORT}: ${r[0]}: 分類がアプリの不具合で、4 点の点検が「${r[four]}」、判定が「${r[vote]}」`);
    }
    const failing = new Map();
    let reps = [...ALL1, ...ALL2];
    try { reps = reps.concat(singleReports()); } catch { /* 1 ファイルずつの流しを読めないときは、single の条件が 2 を出す */ }
    for (const f of reps) {
      let j;
      try { j = JSON.parse(fs.readFileSync(f, 'utf8')).run ?? {}; } catch { continue; }
      for (const x of (j.results ?? []).filter((y) => y.selected && y.kind === 'test' && y.status !== 'passed')) if (idOf(x.file) && !failing.has(idOf(x.file))) failing.set(idOf(x.file), f);
    }
    for (const [id, c] of lastClass()) if (LEFT.test(c ?? '') && failing.has(id)) fail(`${SORT}: ${id}: 最後の行の分類が「${c}」のまま、${failing.get(id)} で落ちている`);
  }],
  // 同じフォルダの静的な確かめのスクリプトを流し、その終了コードを条件の終了コードにする。
  ['静的な確かめ', () => {
    const r = spawnSync(process.execPath, [STATIC, stage], { encoding: 'utf8' });
    const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
    if (r.status === 2 || r.status === null) throw new Unreadable(out[0] ?? 'check-test-files.mjs を流せない');
    if (r.status !== 0) for (const l of out) fail(l);
  }],
  // .env.local の 6 文字以上の値が、コードと md にない。値は出さず、ファイルの名前と種類の数だけを出す。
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
  // 試しのファイルの置き場がない。
  ['試しのファイル', () => { if (fs.existsSync('.e2e/try-files')) fail('.e2e/try-files が残っている'); }],
];

// 条件を順にすべて確かめ、条件ごとの終了コードを決める。出力は、終わりにまとめて出す。
const lines = [];
const codes = [];
let reason = '';
for (const [name, cond] of CONDITIONS) {
  errors = [];
  let code;
  try { cond(); code = errors.length > 0 ? 1 : 0; } catch (e) {
    code = 2;
    errors.push(e.message);
    if (!reason) reason = `終わりの条件 ${name}: ${e.message}`;
  }
  lines.push(...errors, `終わりの条件 ${name}: 終了コード ${code}`);
  codes.push(code);
}
const total = codes.includes(2) ? 2 : codes.includes(1) ? 1 : 0;
if (total === 2) console.log(`呼び出しの誤りか読むファイルがない: ${reason}`);
for (const l of lines) console.log(l);
process.exit(total);
