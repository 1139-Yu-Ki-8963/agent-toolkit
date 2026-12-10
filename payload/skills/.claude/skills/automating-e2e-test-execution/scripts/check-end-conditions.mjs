#!/usr/bin/env node
// 終わりの条件 10 本を確かめる(step 7-1)。カレントのフォルダは <e2e のフォルダ>。
// 使い方: node check-end-conditions.mjs <工程>
// 条件ごとに、違反の行と「終わりの条件 <名前>: 終了コード <値>」の行を出す。秘密の値は出さない。
// 終了コード: 0 はすべて合格、1 は不合格あり、2 は呼び出しの誤りか、読むファイルがない。
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { maskText } from './read-masked.mjs';

const [stage] = process.argv.slice(2);
if (!stage) { console.log('呼び出しの誤り: check-end-conditions.mjs <工程>'); process.exit(2); }
// 元のテストケースの md のパスは、setting-up-e2e-testing が e2e のフォルダに書いた場所のファイル(テストケースの場所-<工程>.txt)の 1 行目とする。元の md は読むだけで、書き換えない。
const PLACE = `テストケースの場所-${stage}.txt`;
const MD = fs.existsSync(PLACE) ? fs.readFileSync(PLACE, 'utf8').split('\n')[0].trim() : PLACE;
const SORT = `仕分け-${stage}.md`;
const MATCH = `突き合わせ-${stage}.md`;
const PROPOSAL = 'テストケースの修正の提案';
// 実行しない行の提案の根拠の頭の語(手順をこの e2e の道具でそのまま行えない行と、前提条件の「画面:」の URL をテストケースが決めていない行)。
const NOT_RUN = ['テストケースの手順を、この e2e の道具ではそのまま行えない', 'テストケースが画面の URL を決めていない'];
// 判定者を足しても、はいといいえが同数のまま残った行の提案の根拠の頭の語。
const SPLIT = '判定が割れたまま';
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
// 表の行を、列の名前を鍵にした組にする。
const objs = (t) => t.rows.map((r) => Object.fromEntries(t.cols.map((c, k) => [c, r[k] ?? ''])));
const results = (files) => files.flatMap((f) => (readJson(f).run?.results ?? []).filter((x) => x.selected));
// 環境変数のファイル(.env.local とパスワードのファイル)の字を node:util の parseEnv で読み、[名前, 値] の配列を返す(check-preparation-gates.mjs の envPairs と同じ)。
const envPairs = (text) => Object.entries(parseEnv(text));
// 値を囲む ` を外した字にする。
const bare = (v) => String(v ?? '').trim().replace(/^`(.*)`$/u, '$1').trim();
// 準備情報の アカウント.passwordFile の値から、パスワードのファイルの絶対パスを返す。値が空か「ない」のときと、欄がないときは null。
// check-preparation-gates.mjs と setting-up-e2e-testing の passwordFilePath と同じく、アカウント.passwordFile は「ない」か絶対のパスとし、それ以外は読めない誤り(終了コード 2)を投げる。
function passwordFilePath(info) {
  const p = bare(info?.categories?.アカウント?.passwordFile?.value);
  if (!p || p === 'ない') return null;
  if (!path.isAbsolute(p) && !/^[A-Za-z]:[\\/]/.test(p)) throw new Unreadable('準備情報の アカウント.passwordFile が「ない」でも絶対のパスでもない(check-password-file.mjs が出す path を書く)');
  return p;
}
// 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つか(テストケースが利用者かデータを決めていない行)。check-preparation-gates.mjs の untriedRows と同じ条件。
const undecidedPerson = (pre) => /仮-\d+/.test(String(pre ?? '').match(/だれ: ([^。]+)。/)?.[1] ?? '') || /仮-\d+/.test(String(pre ?? '').match(/データ: (.+)。\s*$/)?.[1] ?? '');

const idOf = (f) => (typeof f === 'string' && f.startsWith(`tests/${stage}-`) && f.endsWith('.e2e.ts') ? f.slice(`tests/${stage}-`.length, -'.e2e.ts'.length) : null);
const LEFT = /^(コードの誤り|準備の不足|時々落ちる)$/;
const SORTED = /^(アプリの不具合|保留\(テストケースの修正の提案\)|保留\(設計書への質問\))$/;
// 仕分けの列「4 点の点検」の値の形と、4 点とも通った値。
const FOUR = /^操作する人 (通った|外れた|見ていない)、事前データと場面 (通った|外れた|見ていない)、手順のとおり (通った|外れた|見ていない)、確かめる文 (通った|外れた|見ていない)$/;
const PASSED = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
// 仕分けの最初の表の、ID ごとの同じ回の行の分類の一覧を返す。同じ回の行は、ID ごとの最後の行と、最後の行の原因が「役割 <役割>: 」で始まるときは、
// その直前に続く、原因が「役割 」で始まる違う役割の同じ ID の行とする(「A か B」の行は、同じ回に、落ちた役割ごとに 1 行ずつを続けて書く)。
// 仕分けを読めないときは空を返す(仕分けの条件が 2 を出す)。
function lastClass() {
  let t;
  try { t = tables(fs.readFileSync(SORT, 'utf8'))[0]; } catch { return new Map(); }
  const id = t ? t.cols.indexOf('ID') : -1;
  const c = t ? t.cols.indexOf('分類') : -1;
  const why = t ? t.cols.indexOf('原因') : -1;
  if (id < 0 || c < 0) return new Map();
  const role = (r) => (why < 0 ? undefined : String(r[why] ?? '').match(/^役割 ([^:]+):/)?.[1]);
  const out = new Map();
  for (const key of new Set(t.rows.map((r) => r[id]))) {
    const last = t.rows.map((r, k) => (r[id] === key ? k : -1)).filter((k) => k >= 0).pop();
    const group = [t.rows[last]];
    if (role(t.rows[last])) for (let k = last - 1; k >= 0 && t.rows[k][id] === key && role(t.rows[k]) && !group.some((g) => role(g) === role(t.rows[k])); k--) group.unshift(t.rows[k]);
    out.set(key, group.map((r) => r[c]));
  }
  return out;
}
// 仕分けで、同じ回の行のすべてがアプリの不具合か保留に分かれた ID。この ID のテストは、落ちても終わりの条件を止めない。
const allowed = () => new Set([...lastClass()].filter(([, cs]) => cs.every((c) => SORTED.test(c ?? ''))).map(([id]) => id));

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
// テストケースの表の行ごとに、テストのファイルが 1 つあり、report の中のそのファイルのテストが 1 件以上(「A か B」の行は役割ごと)で、
// すべてが合格するか、落ちたテストを持つ行が仕分けでアプリの不具合か保留に分かれ、表にない行のファイルがない。
// 実行しない行(step 3-4 でテストのファイルを書かなかった行)は、ファイルを持たず、実行した結果を見ない。
function checkRows(reports) {
  const ok = allowed();
  const md = firstTable(MD);
  const want = values(md, 'ID');
  const skip = notRunIds();
  const files = list('tests').filter((f) => f.startsWith(`${stage}-`) && f.endsWith('.e2e.ts'));
  const rs = results(reports).filter((x) => x.kind === 'test');
  for (const id of want) {
    const f = `tests/${stage}-${id}.e2e.ts`;
    if (skip.has(id)) { if (files.includes(path.basename(f))) fail(`${id}: 実行しない行(${MATCH} の表「${PROPOSAL}」に、根拠が「${NOT_RUN.join('」か「')}」で始まる提案を持つ行か、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行)なのに、${f} がある`); continue; }
    if (!files.includes(path.basename(f))) { fail(`${id}: ${f} がない`); continue; }
    const mine = rs.filter((x) => x.file === f);
    const bad = mine.filter((x) => x.status !== 'passed');
    if (mine.length === 0) fail(`${id}: report の中の ${f} のテストが 0 件(1 件以上のはず)`);
    else if (bad.length > 0 && !ok.has(id)) fail(`${id}: ${bad.map((x) => (mine.length > 1 ? `${x.status}(${(x.titlePath ?? []).at(-1) ?? ''})` : x.status)).join('、')}(仕分けで、アプリの不具合か保留に分かれていない)`);
  }
  for (const f of files) { const id = f.slice(stage.length + 1, -'.e2e.ts'.length); if (!want.includes(id)) fail(`tests/${f}: テストケースの md にない行のファイル`); }
}
// 実行しない行の ID を返す。実行しない行は、表「テストケースの修正の提案」に、根拠が NOT_RUN のどれかで始まる提案の行を持つ行と、
// 元の md の前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(undecidedPerson)とする。
// このスキルは、提案を元の md にもほかのファイルにも入れないので、提案の承認の値にかかわらず実行しない。承認が「する」の提案は、step 2-3 で中止するので、ここでは違反として出す。
// 突き合わせか提案の表がないときは、元の md から決めた行だけを返す(仕分けの条件が 2 を出す)。
function notRunIds() {
  const out = new Set(objs(firstTable(MD)).filter((x) => undecidedPerson(x['前提条件'])).map((x) => x.ID));
  let p;
  try { p = tables(fs.readFileSync(MATCH, 'utf8')).find((x) => x.head === PROPOSAL); } catch { return out; }
  if (!p) return out;
  for (const x of objs(p)) {
    if (x['承認'] === 'する') fail(`${x.ID}: ${MATCH} の表「${PROPOSAL}」に、承認が「する」の提案がある(designing-black-box-test-cases で元の md を直して承認し、setting-up-e2e-testing から実行し直す)`);
    if (NOT_RUN.some((w) => String(x['根拠'] ?? '').startsWith(w))) out.add(x.ID);
  }
  return out;
}
// 1 ファイルずつ実行した結果の report.json(results/single/<工程>-*/report.json)を集める。
function singleReports() {
  const dirs = list('results/single').filter((d) => d.startsWith(`${stage}-`));
  if (dirs.length === 0) throw new Unreadable(`results/single/${stage}-*/report.json がない`);
  return dirs.map((d) => `results/single/${d}/report.json`);
}

// ── 保留の行の確かめ。check-end-conditions.mjs と write-results-md.mjs に、ここから heldRows までを同じ形で写す。──
// 引数: t は仕分けの最初の表、p は表「テストケースの修正の提案」(どれも { cols, rows })。sortName と matchName は、違反の行に出す仕分けと突き合わせのファイルの名前。
// 保留の行は 4 点とも通る(役割か所属を決めていない提案を持つ保留(テストケースの修正の提案)の行だけは、1 点目が外れてもよい)。
// 保留(テストケースの修正の提案)の行は、表「テストケースの修正の提案」の列「ID」に同じ ID の行を持つ。列がないときは、その確かめをしない(列の抜けは呼ぶ側が出す)。
// 戻り値: 違反の行の配列。
function heldRows(t, p, sortName, matchName) {
  const ALL_PASSED = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
  const NO_ROLE = 'テストケースが役割か所属を決めていない';
  const [idc, cls, four] = ['ID', '分類', '4 点の点検'].map((n) => t.cols.indexOf(n));
  const [pid, why] = ['ID', '根拠'].map((n) => p.cols.indexOf(n));
  const out = [];
  for (const r of t.rows) {
    const id = idc >= 0 ? r[idc] ?? '' : '';
    const v = cls >= 0 ? r[cls] ?? '' : '';
    const held = v === '保留(テストケースの修正の提案)';
    const role = pid >= 0 && why >= 0 && p.rows.some((x) => x[pid] === id && String(x[why] ?? '').startsWith(NO_ROLE));
    if (v.startsWith('保留(') && four >= 0 && r[four] !== ALL_PASSED && !(held && /^操作する人 外れた、/.test(r[four] ?? '') && role)) out.push(`${sortName}: ${id}: 分類が「${v}」で、4 点の点検が「${r[four]}」`);
    if (held && pid >= 0 && !p.rows.some((x) => x[pid] === id)) out.push(`${sortName}: ${id}: 分類が保留(テストケースの修正の提案)で、${matchName} の表「テストケースの修正の提案」にこの ID の行がない`);
  }
  return out;
}
// ── 保留の行の確かめ、ここまで ──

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
  // ID ごとの最後の行が、コードの誤り、準備の不足、時々落ちるのまま、全行の実行か 1 ファイルずつの実行で落ちていない。
  ['仕分け', () => {
    const t = firstTable(SORT);
    for (const c of ['落ちた実行', '原因', '根拠', '直したファイル']) col(t, c);
    const idc = col(t, 'ID');
    const cls = col(t, '分類');
    const done = col(t, '直したか');
    const four = col(t, '4 点の点検');
    const vote = col(t, '判定(はいの数/人数)');
    const before = col(t, '変える前の確かめる文');
    const after = col(t, '変えた後の確かめる文');
    const p = tables(read(MATCH)).find((x) => x.head === PROPOSAL);
    if (!p) throw new Unreadable(`${MATCH} に、見出し「${PROPOSAL}」の下の表がない`);
    const pid = col(p, 'ID');
    const why = p.cols.indexOf('根拠');
    // 提案の表の行は、元の文と直す案を持つ。
    const [pf, pt] = [col(p, '元の文'), col(p, '直す案')];
    for (const x of p.rows) if (pf >= 0 && pt >= 0 && (!(x[pf] ?? '').trim() || !(x[pt] ?? '').trim())) fail(`${MATCH}: 表「${PROPOSAL}」の ${pid >= 0 ? x[pid] : '?'} の行の、元の文か直す案が空`);
    const md = firstTable(MD);
    const lastChange = new Map();
    // 保留の行の確かめ(step 6-1 の write-results-md.mjs も同じ heldRows で確かめる)。
    heldRows(t, p, SORT, MATCH).forEach(fail);
    for (const r of t.rows) {
      const id = idc >= 0 ? r[idc] ?? '' : '';
      const v = r[cls] ?? '';
      if (cls >= 0 && !LEFT.test(v) && !SORTED.test(v)) fail(`${SORT}: ${id}: 分類が「${v}」`);
      else if (cls >= 0 && done >= 0 && r[done] !== (LEFT.test(v) ? 'はい' : '不要')) fail(`${SORT}: ${id}: 分類が「${v}」で、直したかが「${r[done]}」`);
      // 4 点の点検は決まった形か「なし」、判定は「<はいの数>/<人数>」(人数は 2 以上。判定が割れたままの保留の行は 2 未満も許す)か「なし」で、アプリの不具合の行は 4 点とも通り、はいが多数。
      const m = String(r[vote] ?? '').match(/^(\d+)\/(\d+)$/);
      const has = (w) => pid >= 0 && why >= 0 && p.rows.some((x) => x[pid] === id && String(x[why] ?? '').startsWith(w));
      const held = v === '保留(テストケースの修正の提案)';
      const tie = m && (2 * m[1] === +m[2] || +m[2] < 2);
      if (four >= 0 && r[four] !== 'なし' && !FOUR.test(r[four] ?? '')) fail(`${SORT}: ${id}: 4 点の点検が「${r[four]}」`);
      if (vote >= 0 && r[vote] !== 'なし' && !(m && +m[1] <= +m[2] && (+m[2] >= 2 || (held && has(SPLIT))))) fail(`${SORT}: ${id}: 判定が「${r[vote]}」`);
      if (v === 'アプリの不具合' && four >= 0 && vote >= 0 && !(r[four] === PASSED && m && 2 * m[1] > +m[2])) fail(`${SORT}: ${id}: 分類がアプリの不具合で、4 点の点検が「${r[four]}」、判定が「${r[vote]}」`);
      // 判定が同数のまま残った行(はいの数の 2 倍が人数か、数えた答えが 2 つより少ない)は、分類が保留(テストケースの修正の提案)で、根拠が SPLIT で始まる同じ ID の提案の行を持つ。
      if (tie && (!held || !has(SPLIT))) fail(`${SORT}: ${id}: 判定が「${r[vote]}」で同数のまま、分類が「${v}」か、${MATCH} の表「${PROPOSAL}」に、根拠が「${SPLIT}」で始まるこの ID の行がない`);
      // 変える前と後の確かめる文は、両方「なし」か、両方が「期待結果 <番号>: <expect の文>」を「 / 」でつないだ形の違う文で、
      // 「なし」でない行は、分類がコードの誤りで、4 点の点検の確かめる文が外れ、番号がその行の期待結果の番号にある。
      // 4 点の点検の確かめる文が外れた行は、変える前と後の文を「なし」にしない。
      if (before < 0 || after < 0) continue;
      const [b, a] = [r[before] ?? '', r[after] ?? ''];
      if (/確かめる文 外れた$/.test(r[four] ?? '') && (b === 'なし' || a === 'なし')) { fail(`${SORT}: ${id}: 4 点の点検の確かめる文が「外れた」で、変える前か後の確かめる文が「なし」`); continue; }
      if (b === 'なし' && a === 'なし') continue;
      const parts = (x) => x.split(' / ').map((y) => y.trim().match(/^期待結果 (\d+): (.+)$/));
      if (b === 'なし' || a === 'なし' || b === a || [...parts(b), ...parts(a)].some((x) => !x)) { fail(`${SORT}: ${id}: 変える前の確かめる文が「${b}」、変えた後の確かめる文が「${a}」`); continue; }
      if (v !== 'コードの誤り' || !/確かめる文 外れた$/.test(r[four] ?? '')) fail(`${SORT}: ${id}: 確かめる文を変えたのに、分類が「${v}」で、4 点の点検が「${r[four]}」`);
      const row = objs(md).find((x) => x.ID === id);
      const nums = [...String(row?.['期待結果'] ?? '').matchAll(/(?:^|\s)(\d+)\. /g)].map((x) => x[1]);
      for (const x of [...parts(b), ...parts(a)]) if (!nums.includes(x[1])) fail(`${SORT}: ${id}: 確かめる文の「期待結果 ${x[1]}」が、テストケースの期待結果の番号にない`);
      // 変えた後の文は、その番号の期待結果の文の「」の値をすべて持つ。
      const itemOf = (n) => String(row?.['期待結果'] ?? '').split(/(?:^|\s|(?<=。))外した項目: /)[0].match(new RegExp(`(?:^|\\s)${n}\\. ([\\s\\S]*?)(?=\\s\\d+\\. |$)`))?.[1] ?? '';
      for (const x of parts(a)) for (const q of [...itemOf(x[1]).matchAll(/「([^「」]+)」/g)].map((y) => y[1])) if (!x[2].includes(q)) fail(`${SORT}: ${id}: 変えた後の確かめる文「${x[2]}」が、期待結果 ${x[1]} の「${q}」を持たない`);
      lastChange.set(id, { b: parts(b).map((x) => x[2]), a: parts(a).map((x) => x[2]) });
    }
    // ID ごとの最後の変更の、変えた後の文が今のテストのファイルにあり、変える前の文がない(空白の違いは見ない)。
    const flat = (x) => x.replace(/\s+/g, ' ').trim();
    for (const [id, c] of lastChange) {
      const f = `tests/${stage}-${id}.e2e.ts`;
      let text;
      try { text = flat(fs.readFileSync(f, 'utf8')); } catch { fail(`${SORT}: ${id}: ${f} を読めない`); continue; }
      for (const x of c.a) if (!text.includes(flat(x))) fail(`${SORT}: ${id}: 変えた後の確かめる文「${x}」が ${f} にない`);
      for (const x of c.b) if (text.includes(flat(x))) fail(`${SORT}: ${id}: 変える前の確かめる文「${x}」が ${f} に残っている`);
    }
    const failing = new Map();
    let reps = [...ALL1, ...ALL2];
    try { reps = reps.concat(singleReports()); } catch { /* 1 ファイルずつの実行の結果を読めないときは、single の条件が 2 を出す */ }
    for (const f of reps) {
      let j;
      try { j = JSON.parse(fs.readFileSync(f, 'utf8')).run ?? {}; } catch { continue; }
      for (const x of (j.results ?? []).filter((y) => y.selected && y.kind === 'test' && y.status !== 'passed')) if (idOf(x.file) && !failing.has(idOf(x.file))) failing.set(idOf(x.file), f);
    }
    for (const [id, cs] of lastClass()) for (const c of cs) if (LEFT.test(c ?? '') && failing.has(id)) fail(`${SORT}: ${id}: 同じ回の行の分類が「${c}」のまま、${failing.get(id)} で落ちている`);
  }],
  // 同じフォルダの静的な確かめのスクリプトを実行し、その終了コードを条件の終了コードにする。
  ['静的な確かめ', () => {
    const r = spawnSync(process.execPath, [STATIC, stage], { encoding: 'utf8' });
    const out = (r.stdout ?? '').split('\n').filter((l) => l !== '');
    if (r.status === 2 || r.status === null) throw new Unreadable(out[0] ?? 'check-test-files.mjs を実行できない');
    if (r.status !== 0) for (const l of out) fail(l);
  }],
  // .env.local と、準備情報.json の アカウント.passwordFile が指すパスワードのファイル(「ない」でないとき)の 6 文字以上の値が、元の md のほかの、
  // コードと md と、準備情報.json と 準備情報.html と 準備情報/ の HTML にない(準備の検査 9 と同じ範囲を探す。元の md が字のまま書いたパスワードも、
  // テストのファイルや結果のファイルに写っていれば見つける)。元の md は、実のパスで比べて探す先から外す。同じ変数の名前が 2 つのファイルの両方にないことも見る。
  // 値は出さず、ファイルの名前と種類の数と変数の名前だけを出す。.env.local がないときは、値のないファイルとして扱い、
  // 6 文字以上の値が 1 つもないときは、準備情報.json がないか、use が「使う」のアカウントがあるときだけ違反にする。
  // パスワードのファイルがないときは違反にし、読めないときは、読めない理由の符号を持つ誤りを投げる(終了コード 2。準備の検査 9 と同じ)。
  ['秘密の値', () => {
    let info = null;
    try { info = JSON.parse(fs.readFileSync('準備情報.json', 'utf8')); } catch { info = null; }
    const pw = passwordFilePath(info);
    const local = fs.existsSync('.env.local') ? envPairs(read('.env.local')) : [];
    if (pw && !fs.existsSync(pw)) fail(`パスワードのファイル ${pw}(準備情報の アカウント.passwordFile)がない(使う人が置くか、step 5-1 で use を決め直す)`);
    let file = [];
    if (pw && fs.existsSync(pw)) { try { file = envPairs(fs.readFileSync(pw, 'utf8')); } catch (e) { throw new Unreadable(`パスワードのファイル ${pw}(準備情報の アカウント.passwordFile)を読めない(${e.code})`); } }
    const inLocal = new Set(local.map(([n]) => n));
    for (const n of new Set(file.map(([k]) => k))) if (inLocal.has(n)) fail(`変数 ${n} が、.env.local とパスワードのファイル(準備情報の アカウント.passwordFile)の両方にある(1 か所だけに置く)`);
    const vals = [...new Set([...local, ...file].map(([, v]) => v).filter((v) => v && v.length >= 6))];
    const accounts = Array.isArray(info?.categories?.アカウント?.accounts) ? info.categories.アカウント.accounts : [];
    if (vals.length === 0 && (!info || accounts.some((a) => bare(a?.use) === '使う'))) fail('.env.local とパスワードのファイルに、6 文字以上の値がない(use が「使う」のアカウントがある)');
    const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
    const given = real(MD);
    const mds = fs.readdirSync('.').filter((n) => n.endsWith('.md'));
    for (const f of walk(['tests', 'prep', 'services', 'tools', 'e2e.config.ts', '準備情報.json', '準備情報.html', '準備情報', ...mds]).filter((x) => real(x) !== given)) {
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
for (const l of lines) console.log(maskText(l));
process.exit(total);
