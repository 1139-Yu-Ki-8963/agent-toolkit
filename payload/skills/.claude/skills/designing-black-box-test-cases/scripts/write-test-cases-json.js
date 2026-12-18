#!/usr/bin/env node
// 目的: 部分の JSON を束ねて、指摘の番号を振り、節「今回の状態」を作り、形と工程の決まりを通ったときだけ、テストケースの JSON を書く。
// 引数: <出力する JSON のパス> <部分の JSON のパス>... [--prev <前の回のテストケースの JSON のパス>]
// 読むもの: 部分の JSON と、--prev の JSON と、check-test-cases-json.js と check-stage-boundary.js と、その先のテストベースのファイル
// 書くもの: 出力する JSON のパスのファイル 1 つ(外れが 1 件でもあるときは何も書かない)。部分の JSON と前の回の JSON は書き換えない
// 終了コード: 0 は書けた(標準出力に numbers、count、total、diff を持つ JSON を 1 行で出す)。1 は外れがある(標準エラーに 1 行 1 件)。2 は引数の誤り
//
// 部分の JSON は、最終の JSON の部分集合の形で、トップの欄と、配列の欄 テストケース と、節の中の節を、好きな単位で分けて持つ。
//   - テストケースと、トップの欄 シナリオ と、配列の節は、部分の順に連結する。シナリオを持つ JSON では、節「網羅」の行が持つ欄 シナリオ の ID から、属するテストケースの ID を、その行の欄 テストケース に足す。
//   - テストケースの欄 シナリオ は、そのまま書く(シナリオの ID の存在は check-test-cases-json.js が確かめる)。テストベースは、重ならない項目を連結する。節「読んだ範囲」は、ファイルと候補を連結する。
//   - ほかの欄(工程、確かめる範囲、テスト環境、節の調べた候補)を 2 つの部分が違う値で持つときは、外れとする。
//   - 節「今回の状態」は、スクリプトが作る。部分の JSON は、その中の欄「調べた候補」だけを持ってよい。
//   - 節「テストベースへの指摘」の行は、欄「番号」の代わりに、欄 key(「新-<番号>」)と欄 same(前の回の指摘の番号の整数か、無いときは 0)を持つ。
//     ほかの節の欄「指摘」は、「新-<番号>」で参照してよく、文の中は「指摘-新-<番号>」で参照してよい。スクリプトが、番号に置き換える。
// 番号の振り方: 指摘は、same の番号をそのまま使い、新しい指摘に、(前の回の JSON の最大の指摘の番号 + 1)から、key の番号の小さい順に振る。
//   テストケースの ID と仮の番号は、AI が部分に書き、前の回に同じ番号がない新しい番号が、これまでに振った最大の番号より大きいかを確かめる。
'use strict';
const fs = require('fs');
const path = require('path');
const { validate } = require('./check-test-cases-json.js');
const { checkBoundary } = require('./check-stage-boundary.js');

const TOP_KEYS = ['工程', 'テストベース', '確かめる範囲', 'テスト環境', 'テストケース', '節', 'シナリオ'];
const SECTION_KEYS = ['今回の状態', '網羅', 'トレーサビリティ', 'テスト技法の選定', '仮に決めた点', '足りない箇所', 'テストしない範囲', '読んだ範囲', '見出しの分け方', 'テストベースへの指摘'];
const CASE_KEYS = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', '先に行うテストケース', '準備', '手順', '結果'];
const FINDING_KEYS = ['番号', '種類', '場所', 'ファイル', '行', '問題', '直し方の案', '確かめる相手', '影響'];
const FINDING_PART_KEYS = ['key', 'same', ...FINDING_KEYS.slice(1)];
const KINDS = ['欠落', '矛盾', '曖昧'];
const EMPTY_RESULT = { 結果: '実行前', 実際の結果: [], 判定: '', 実施日: '', 実施者: '', 実施した環境: '', 証跡: [], 保留の理由: '', 修正の提案: [] };

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const A = v => (Array.isArray(v) ? v : []);
const O = v => (isObj(v) ? v : {});
const numOf = s => Number(String(s).replace(/^\D+-/, ''));
const byNum = (a, b) => a - b;
// 並び順の違いと欄の順の違いを除いた比べ方のため、欄の名前を並べ替えて文字列にする
const canon = v => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : isObj(v) ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v));

function usage() {
  process.stderr.write('使い方: node write-test-cases-json.js <出力する JSON のパス> <部分の JSON のパス>... [--prev <前の回のテストケースの JSON のパス>]\n');
  process.exit(2);
}

const args = process.argv.slice(2);
let prevPath = null;
const rest = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--prev') { if (prevPath !== null || i + 1 >= args.length) usage(); prevPath = args[++i]; } else rest.push(args[i]);
}
if (rest.length < 2) usage();
const outPath = rest[0];
const partPaths = rest.slice(1);

const errors = [];
const err = m => errors.push(m);
function bail() {
  for (const e of errors) process.stderr.write(e + '\n');
  process.exit(1);
}
function readJson(p, label) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { err(label + ' ' + p + ' を JSON として読めない(' + (e.code || e.message) + ')'); return null; }
}

// ---- 読む ----
const parts = partPaths.map(p => ({ p, name: path.basename(p), obj: readJson(p, '部分の JSON') }));
let prev = null;
if (prevPath !== null) {
  prev = readJson(prevPath, '前の回の JSON');
  if (prev !== null) for (const e of validate(prev)) err('前の回の JSON ' + prevPath + ' が形を満たさない: ' + e);
}
for (const x of parts) if (x.obj !== null && !isObj(x.obj)) { err('部分の JSON ' + x.p + ' がオブジェクトでない'); x.obj = null; }
if (errors.length) bail();

// ---- 束ねる ----
const top = {};
const cases = [];
const scenarios = [];
const sec = {};
const stateCand = { v: undefined, from: '' };
const partFindings = [];
const scalar = (store, k, v, from, label) => {
  if (v === undefined) return;
  if (k in store && canon(store[k]) !== canon(v)) err(label + ' が衝突している: ' + store['@' + k] + ' と ' + from + ' が、違う値を持つ');
  else { store[k] = v; store['@' + k] = from; }
};
for (const { name, obj } of parts) {
  for (const k of Object.keys(obj)) if (!TOP_KEYS.includes(k)) err(name + ': 決まった欄の外の欄: ' + k);
  for (const k of ['工程', '確かめる範囲', 'テスト環境']) scalar(top, k, obj[k], name, k);
  if (obj['テストベース'] !== undefined) {
    if (!Array.isArray(obj['テストベース'])) err(name + ': テストベース が配列でない');
    else top['テストベース'] = [...new Set([...(top['テストベース'] || []), ...obj['テストベース']])];
  }
  if (obj['シナリオ'] !== undefined) {
    if (!Array.isArray(obj['シナリオ'])) err(name + ': シナリオ が配列でない');
    else for (const sc of obj['シナリオ']) scenarios.push(sc);
  }
  if (obj['テストケース'] !== undefined) {
    if (!Array.isArray(obj['テストケース'])) err(name + ': テストケース が配列でない');
    else for (const tc of obj['テストケース']) cases.push(tc);
  }
  if (obj['節'] === undefined) continue;
  if (!isObj(obj['節'])) { err(name + ': 節 がオブジェクトでない'); continue; }
  for (const k of Object.keys(obj['節'])) {
    const v = obj['節'][k];
    if (!SECTION_KEYS.includes(k)) { err(name + ': 節に決まった節の外の節: ' + k); continue; }
    if (k === '今回の状態') {
      if (!isObj(v)) { err(name + ': 節.今回の状態 がオブジェクトでない'); continue; }
      for (const s of Object.keys(v)) {
        if (s !== '調べた候補') err(name + ': 節.今回の状態.' + s + ' は、スクリプトが作る欄で、部分の JSON に書いてはいけない(書いてよいのは 調べた候補 だけ)');
      }
      if (v['調べた候補'] !== undefined) {
        if (stateCand.v !== undefined && stateCand.v !== v['調べた候補']) err('節.今回の状態.調べた候補 が衝突している: ' + stateCand.from + ' と ' + name + ' が、違う値を持つ');
        else { stateCand.v = v['調べた候補']; stateCand.from = name; }
      }
    } else if (k === '読んだ範囲') {
      if (!isObj(v)) { err(name + ': 節.読んだ範囲 がオブジェクトでない'); continue; }
      sec[k] = sec[k] || { ファイル: [], 候補: [] };
      for (const s of Object.keys(v)) {
        if (!['ファイル', '候補'].includes(s)) err(name + ': 節.読んだ範囲.' + s + ' は、決まった欄の外の欄');
        else if (!Array.isArray(v[s])) err(name + ': 節.読んだ範囲.' + s + ' が配列でない');
        else sec[k][s].push(...v[s]);
      }
    } else if (!Array.isArray(v)) err(name + ': 節.' + k + ' が配列でない');
    else if (k === 'テストベースへの指摘') v.forEach((row, i) => partFindings.push({ row, at: name + ': 節.テストベースへの指摘[' + i + ']' }));
    else sec[k] = (sec[k] || []).concat(v);
  }
}
for (const k of ['工程', '確かめる範囲', 'テスト環境']) { delete top['@' + k]; }

// ---- 指摘の番号 ----
const prevFindingNums = new Set(A(prev && O(prev['節'])['テストベースへの指摘']).map(r => O(r)['番号']).filter(Number.isInteger));
const prevFindingMax = Math.max(0, ...prevFindingNums);
const keys = new Set();
const sames = new Set();
const fRows = [];
for (const { row, at } of partFindings) {
  if (!isObj(row)) { err(at + ' がオブジェクトでない'); continue; }
  if ('番号' in row) err(at + '.番号 は、スクリプトが振る欄で、部分の JSON に書いてはいけない(key と same を書く)');
  for (const k of Object.keys(row)) if (!FINDING_PART_KEYS.includes(k) && k !== '番号') err(at + '.' + k + ': 決まった欄の外の欄');
  if (typeof row.key !== 'string' || !/^新-\d+$/.test(row.key)) { err(at + '.key が「新-<番号>」の形でない: ' + JSON.stringify(row.key)); continue; }
  if (keys.has(row.key)) err(at + '.key が重なる: ' + row.key);
  keys.add(row.key);
  if (!Number.isInteger(row.same) || row.same < 0) err(at + '.same が 0 以上の整数でない: ' + JSON.stringify(row.same));
  else if (row.same > 0) {
    if (!prevFindingNums.has(row.same)) err(at + '.same「' + row.same + '」が、前の回の JSON にない指摘の番号');
    if (sames.has(row.same)) err(at + '.same「' + row.same + '」が、ほかの行と重なる(同じ指摘は 1 件に束ねる)');
    sames.add(row.same);
  }
  fRows.push(row);
}
fRows.sort((a, b) => numOf(a.key) - numOf(b.key));
const numbers = {};
let next = prevFindingMax + 1;
for (const row of fRows) numbers[row.key] = row.same > 0 ? row.same : next++;
const refErrors = new Set();
// 文字列の中の「新-<番号>」の参照を、「指摘-<番号>」に置き換える。欄「指摘」は値全体が参照、文の中は「指摘-新-<番号>」の形
const sub = (v, key, at) => {
  if (typeof v === 'string') {
    const r = (s, k) => { if (!(k in numbers)) { refErrors.add(at + ': 部分の JSON の指摘にない参照: ' + s); return s; } return '指摘-' + numbers[k]; };
    if (key === '指摘' && /^新-\d+$/.test(v)) return r(v, v);
    return v.replace(/指摘-(新-\d+)/g, (s, k) => r(s, k));
  }
  if (Array.isArray(v)) return v.map((x, i) => sub(x, key, at + '[' + i + ']'));
  if (isObj(v)) { const o = {}; for (const k of Object.keys(v)) o[k] = sub(v[k], k, at + '.' + k); return o; }
  return v;
};

// ---- 最終の JSON の形にする ----
const findingsOut = fRows.map(row => {
  const o = { 番号: numbers[row.key] };
  for (const k of FINDING_KEYS.slice(1)) if (k in row) o[k] = row[k];
  return sub(o, '', '節.テストベースへの指摘[' + row.key + ']');
});
const caseOut = cases.map((tc, i) => {
  if (!isObj(tc)) { err('テストケース[' + i + '] がオブジェクトでない'); return tc; }
  const o = {};
  const t = Object.assign({}, tc);
  if (!('結果' in t)) t['結果'] = EMPTY_RESULT;
  for (const k of CASE_KEYS) if (k in t) o[k] = sub(t[k], k, 'テストケース ' + tc['ID'] + '.' + k);
  for (const k of Object.keys(t)) if (!(k in o)) o[k] = t[k];
  return o;
}).sort((a, b) => numOf(O(a)['ID']) - numOf(O(b)['ID']) || String(O(a)['ID']).localeCompare(String(O(b)['ID'])));
const secOut = {};
for (const k of SECTION_KEYS.slice(1)) {
  if (k === 'テストベースへの指摘') secOut[k] = findingsOut;
  else if (k === '読んだ範囲') secOut[k] = sub(sec[k] || { ファイル: [], 候補: [] }, k, '節.' + k);
  else secOut[k] = sub(sec[k] || [], k, '節.' + k);
}
for (const e of refErrors) err(e);
// 結合と総合: 網羅の行が持つシナリオの ID から、そのシナリオに属するテストケースの ID を、行の欄「テストケース」に足す(手で書かない)
if (scenarios.length) {
  for (const row of A(secOut['網羅'])) {
    if (!isObj(row) || !Array.isArray(row['シナリオ'])) continue;
    const own = caseOut.filter(tc => isObj(tc) && row['シナリオ'].includes(tc['シナリオ'])).map(tc => tc['ID']);
    row['テストケース'] = [...new Set([...A(row['テストケース']), ...own])].sort((a, b) => numOf(a) - numOf(b));
    if (row['網羅'] === '×' && row['テストケース'].length) { row['網羅'] = '○'; row['確かめていない理由'] = ''; }
  }
}

// ---- 前の回と比べる ----
const idsOf = list => A(list).map(tc => O(tc)['ID']).filter(x => typeof x === 'string');
const nowIds = idsOf(caseOut);
const prevCases = new Map(A(prev && prev['テストケース']).map(tc => [O(tc)['ID'], O(tc)]));
const nowPhase = A(secOut['仮に決めた点']).map(r => O(r)['番号']).filter(Number.isInteger);
const prevPhase = new Set(A(prev && O(prev['節'])['仮に決めた点']).map(r => O(r)['番号']).filter(Number.isInteger));
const prevMaxTc = prev ? Math.max(0, O(O(O(prev['節'])['今回の状態'])['これまでに振った最大の番号'])['TC'] || 0, ...[...prevCases.keys()].map(numOf)) : 0;
const prevMaxPhase = prev ? Math.max(0, O(O(O(prev['節'])['今回の状態'])['これまでに振った最大の番号'])['仮'] || 0, ...prevPhase) : 0;
if (prev) {
  if (top['工程'] !== undefined && prev['工程'] !== top['工程']) err('前の回の JSON の工程「' + prev['工程'] + '」が、今回の工程「' + top['工程'] + '」と違う');
  for (const id of nowIds) if (!prevCases.has(id) && numOf(id) <= prevMaxTc) err('テストケース ' + id + ' は、前の回にない新しい ID なのに、これまでに振った最大の番号 ' + prevMaxTc + ' 以下(新しい ID は、最大の番号の次から振る。消した番号は使い回さない)');
  for (const n of nowPhase) if (!prevPhase.has(n) && n <= prevMaxPhase) err('仮-' + n + ' は、前の回にない新しい番号なのに、これまでに振った最大の番号 ' + prevMaxPhase + ' 以下(新しい番号は、最大の番号の次から振る。消した番号は使い回さない)');
}
const beforeF = [...prevFindingNums].sort(byNum);
const afterF = [...new Set(findingsOut.map(r => r['番号']))].sort(byNum);
const diff = {
  removed: beforeF.filter(n => !afterF.includes(n)),
  added: afterF.filter(n => !beforeF.includes(n)),
  kept: afterF.filter(n => beforeF.includes(n)),
};
const changed = [];
if (prev) {
  for (const tc of caseOut) {
    const p = prevCases.get(O(tc)['ID']);
    if (!p) continue;
    const cols = [];
    if (canon(tc['前提条件']) !== canon(p['前提条件'])) cols.push('前提条件');
    if (canon(tc['準備']) !== canon(p['準備'])) cols.push('準備');
    const steps = x => A(O(x)['手順']).map(s => O(s)['手順']);
    const expects = x => A(O(x)['手順']).map(s => O(s)['期待結果']);
    if (canon(steps(tc)) !== canon(steps(p))) cols.push('手順');
    if (canon(expects(tc)) !== canon(expects(p))) cols.push('期待結果');
    if (cols.length) changed.push({ ID: tc['ID'], 作り直した列: cols });
  }
}
const state = {
  回: prev ? '2 回目以降' : '1 回目',
  前の回: prev ? path.resolve(prevPath) : 'なし',
};
if (stateCand.v !== undefined) state['調べた候補'] = stateCand.v;
Object.assign(state, {
  消えた指摘: diff.removed.map(n => '指摘-' + n),
  増えた指摘: diff.added.map(n => '指摘-' + n),
  残った指摘: diff.kept.map(n => '指摘-' + n),
  仮に決めた点の件数: { 前の回: prev ? prevPhase.size : null, 今回: nowPhase.length },
  この工程に影響のある指摘: afterF.map(n => '指摘-' + n),
  追加したテストケース: prev ? nowIds.filter(id => !prevCases.has(id)) : [],
  消したテストケース: prev ? [...prevCases.keys()].filter(id => !nowIds.includes(id)) : [],
  中身が変わったテストケース: changed,
  これまでに振った最大の番号: Object.assign({ TC: Math.max(prevMaxTc, 0, ...nowIds.map(numOf)), 仮: Math.max(prevMaxPhase, 0, ...nowPhase) },
    scenarios.length ? { SC: Math.max(0, O(O(O(prev && prev['節'])['今回の状態'])['これまでに振った最大の番号'])['SC'] || 0, ...scenarios.map(s => numOf(O(s)['ID']))) } : {}),
});

const result = {};
for (const k of ['工程', 'テストベース', '確かめる範囲', 'テスト環境']) if (k in top) result[k] = top[k];
if (scenarios.length) result['シナリオ'] = scenarios;
result['テストケース'] = caseOut;
result['節'] = Object.assign({ 今回の状態: state }, secOut);
if (errors.length) bail();

// ---- 形と工程の決まりを、書く前に通す ----
(async () => {
  for (const e of validate(result)) err(e);
  const base = path.basename(outPath);
  let b;
  try {
    const dirs = [process.cwd()];
    for (let d = path.dirname(path.resolve(outPath)); ; d = path.dirname(d)) { dirs.push(d); if (path.dirname(d) === d) break; }
    b = await checkBoundary(result, base, { baseDirs: dirs });
  } catch (e) { err(e.message); }
  if (b) for (const p of b.problems) err('違反: ' + p);
  if (errors.length) bail();
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');
  const count = {};
  for (const k of KINDS) count[k] = new Set(findingsOut.filter(r => r['種類'] === k).map(r => r['番号'])).size;
  process.stdout.write(JSON.stringify({ numbers, count, total: findingsOut.length, diff }) + '\n');
})().catch(e => { process.stderr.write('失敗: ' + (e && e.message) + '\n'); process.exit(1); });
