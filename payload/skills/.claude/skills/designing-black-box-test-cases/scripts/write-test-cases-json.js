#!/usr/bin/env node
// 目的: 部分の JSON を束ねて、指摘の番号を振り、節「今回の状態」を作り、形と工程の決まりを通ったときだけ、テストケースの JSON を書く。
// 引数: <出力する JSON のパス> <部分の JSON のパス>... [--prev <前の回のテストケースの JSON のパス>] [--yes](既にある違う中身の JSON を上書きする)
// 読むもの: 部分の JSON と、--prev の JSON と、出力先と同じフォルダのシナリオの JSON(トップの欄 シナリオのファイル があるときだけ)と、check-test-cases-json.js と check-stage-boundary.js と、その先のテストベースのファイル
// 書くもの: 出力する JSON のパスのファイル 1 つ(外れが 1 件でもあるときと、今のファイルと同じ中身のときと、既にある違う中身のファイルがあるのに --yes がないときは何も書かない)。部分の JSON と前の回の JSON は書き換えない
// 終了コード: 0 は書けたか、同じ中身で書かなかった(標準出力に numbers、count、total、diff と、書かなかったときは unchanged: true を持つ JSON を 1 行で出す)。1 は外れがある(標準エラーに 1 行 1 件)。2 は引数の誤り。3 は既にある違う中身の JSON があり、--yes がないので書かなかった(標準出力に「上書き: <パス>」の 1 行)
//
// 部分の JSON は、最終の JSON の部分集合の形で、トップの欄と、配列の欄 テストケース と、節の中の節を、好きな単位で分けて持つ。
//   - テストケースと、配列の節は、部分の順に連結する。
//   - テストケースの欄 シナリオ は、そのまま書く(シナリオの ID が元のシナリオの JSON にあることは、check-scenario-links.js が確かめる)。欄 業務 は、出力先と同じフォルダの シナリオのファイル から、そのシナリオの 業務 を写して書く(部分の JSON が違う値の 業務 を持つときは外れ)。トップの欄 シナリオのファイル は、1 つの部分だけが持つ。テストベースは、重ならない項目を連結する。節「読んだ範囲」は、ファイルと候補を連結する。
//   - ほかの欄(工程、確かめる範囲、テスト環境、節の調べた候補)を 2 つの部分が違う値で持つときは、外れとする。
//   - 節「今回の状態」は、スクリプトが作る。部分の JSON は、その中の欄「調べた候補」だけを持ってよい。
//   - 節「テストベースへの指摘」の行は、欄「番号」の代わりに、欄 key(「新-<番号>」)と欄 same(前の回の指摘の番号の整数か、無いときは 0)を持つ。
//     ほかの節の欄「指摘」は、「新-<番号>」で参照してよく、文の中は「指摘-新-<番号>」で参照してよい。スクリプトが、番号に置き換える。
// 番号の振り方: 指摘は、same の番号をそのまま使い、新しい指摘に、(前の回の JSON の最大の指摘の番号 + 1)から、key の番号の小さい順に振る。
//   テストケースの ID と仮の番号は、AI が部分に書き、前の回に同じ番号がない新しい番号が、これまでに振った最大の番号より大きいかを確かめる。
'use strict';
const fs = require('fs');
const path = require('path');
const { validate, validateFile, assignIdentities } = require('./check-test-cases-json.js');
const os = require('os');
const { checkBoundary } = require('./check-stage-boundary.js');

const TOP_KEYS = ['工程', 'テストベース', '確かめる範囲', 'テスト環境', 'シナリオのファイル', 'テストケース', '節'];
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
  process.stderr.write('使い方: node write-test-cases-json.js <出力する JSON のパス> <部分の JSON のパス>... [--prev <前の回のテストケースの JSON のパス>] [--yes]\n');
  process.exit(2);
}

const args = process.argv.slice(2).filter(a => a !== '--yes');
const yes = process.argv.slice(2).includes('--yes');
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
  if (prev !== null) for (const e of validateFile(prevPath)) err('前の回の JSON ' + prevPath + ' が形を満たさない: ' + e);
}
for (const x of parts) if (x.obj !== null && !isObj(x.obj)) { err('部分の JSON ' + x.p + ' がオブジェクトでない'); x.obj = null; }
if (errors.length) bail();

// ---- 束ねる ----
const top = {};
const cases = [];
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
  for (const k of ['工程', '確かめる範囲', 'テスト環境', 'シナリオのファイル']) scalar(top, k, obj[k], name, k);
  if (obj['テストベース'] !== undefined) {
    if (!Array.isArray(obj['テストベース'])) err(name + ': テストベース が配列でない');
    else top['テストベース'] = [...new Set([...(top['テストベース'] || []), ...obj['テストベース']])];
  }
  if (obj['テストケース'] !== undefined) {
    if (!Array.isArray(obj['テストケース'])) err(name + ': テストケース が配列でない');
    else for (const tc of obj['テストケース']) { if (isObj(tc) && ('識別' in tc || 'シナリオの識別' in tc)) err(name + ': テストケース ' + tc['ID'] + ' の 識別 と シナリオの識別 は、スクリプトが作る欄で、部分の JSON に書いてはいけない'); cases.push(tc); }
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
for (const k of ['工程', '確かめる範囲', 'テスト環境', 'シナリオのファイル']) { delete top['@' + k]; }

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
// 結合と総合: テストケースの欄 業務 は、出力先と同じフォルダの シナリオのファイル の、そのシナリオの 業務 から写す(部分の JSON が書いた 業務 は、シナリオの業務と違えば外れとする)
const bizOf = {};
const scIdentOf = {};
if (typeof top['シナリオのファイル'] === 'string' && top['シナリオのファイル'] !== '') {
  const sp = path.join(path.dirname(path.resolve(outPath)), top['シナリオのファイル']);
  const S = readJson(sp, 'シナリオの JSON');
  for (const s of A(S && S['シナリオ'])) if (isObj(s) && typeof s['ID'] === 'string' && typeof s['業務'] === 'string') { bizOf[s['ID']] = s['業務']; if (typeof s['識別'] === 'string') scIdentOf[s['ID']] = s['識別']; }
}
const caseOut = cases.map((tc, i) => {
  if (!isObj(tc)) { err('テストケース[' + i + '] がオブジェクトでない'); return tc; }
  const o = {};
  const t = Object.assign({}, tc);
  if (typeof t['シナリオ'] === 'string' && t['シナリオ'] in bizOf) {
    if ('業務' in t && t['業務'] !== bizOf[t['シナリオ']]) err('テストケース ' + tc['ID'] + '.業務: 部分の JSON の値「' + t['業務'] + '」が、シナリオ ' + t['シナリオ'] + ' の業務「' + bizOf[t['シナリオ']] + '」と違う(欄は書かずに、スクリプトに写させる)');
    t['業務'] = bizOf[t['シナリオ']];
    if (t['シナリオ'] in scIdentOf) t['シナリオの識別'] = scIdentOf[t['シナリオ']];
  }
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
  これまでに振った最大の番号: { TC: Math.max(prevMaxTc, 0, ...nowIds.map(numOf)), 仮: Math.max(prevMaxPhase, 0, ...nowPhase) },
});

const result = {};
for (const k of ['工程', 'テストベース', '確かめる範囲', 'テスト環境', 'シナリオのファイル']) if (k in top) result[k] = top[k];
result['テストケース'] = caseOut;
result['節'] = Object.assign({ 今回の状態: state }, secOut);
if (errors.length) bail();

// ---- 識別、引用、指紋、指摘の状態を足す ----
const lineText = (file, line, dirs) => {
  for (const d of dirs) {
    const p = path.resolve(d, file);
    try { const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/); return line <= lines.length ? lines[line - 1].replace(/\s+/g, ' ').trim() : null; } catch (e) { /* 次の場所を探す */ }
  }
  return null;
};
const withFirst = (o, first) => { const r = {}; for (const k of first) if (k in o) r[k] = o[k]; for (const k of Object.keys(o)) if (!(k in r)) r[k] = o[k]; return r; };
async function enrich(res, dirs) {
  const { fileQuote } = await import('./fingerprint.mjs');
  const ids = assignIdentities(res['テストケース'], 'テストケース');
  res['テストケース'] = res['テストケース'].map((tc, i) => (isObj(tc) ? withFirst({ ...tc, 識別: ids[i] }, ['ID', '識別']) : tc));
  const s = res['節'];
  const phaseIds = assignIdentities(s['仮に決めた点'], '仮');
  s['仮に決めた点'] = s['仮に決めた点'].map((r, i) => withFirst({ ...r, 識別: phaseIds[i] }, ['番号', '識別']));
  const candIds = assignIdentities(s['読んだ範囲']['候補'], '候補');
  s['読んだ範囲']['候補'] = s['読んだ範囲']['候補'].map((r, i) => withFirst({ ...r, 識別: candIds[i] }, ['番号', '識別']));
  const rules = s['トレーサビリティ'].map(r => O(r)['決まり']).filter(isObj);
  const ruleIds = assignIdentities(rules, '決まり');
  let k = 0;
  s['トレーサビリティ'] = s['トレーサビリティ'].map(r => (isObj(r) && isObj(r['決まり']) ? { ...r, 決まり: withFirst({ ...r['決まり'], 識別: ruleIds[k++] }, ['番号', '識別']) } : r));
  const fRowsQ = s['テストベースへの指摘'].map(r => {
    const q = lineText(r['ファイル'], r['行'], dirs);
    if (q === null) { err('節.テストベースへの指摘 ' + r['番号'] + ': ' + r['ファイル'] + ' の ' + r['行'] + ' 行を読めない(引用を作れない)'); return r; }
    return { ...r, 引用: q };
  });
  const fIds = assignIdentities(fRowsQ, '指摘');
  s['テストベースへの指摘'] = fRowsQ.map((r, i) => withFirst({ ...r, 識別: fIds[i], 指紋: { 'fileQuote/v1': fileQuote(r['ファイル'], r['引用'] || '') } }, ['番号', '識別', '種類', '場所', 'ファイル', '行', '引用', '指紋']));
  // 前の回と比べた状態(新しく出た、変わらない、変わった、なくなった)
  const prevRows = new Map(A(prev && O(prev['節'])['テストベースへの指摘']).map(r => [O(O(r)['指紋'])['fileQuote/v1'], O(r)]));
  const nowFp = new Set();
  const stateRows = s['テストベースへの指摘'].map(r => {
    const fp = r['指紋']['fileQuote/v1'];
    nowFp.add(fp);
    const p = prevRows.get(fp);
    return { 指紋: fp, 状態: !p ? '新しく出た' : (p['種類'] === r['種類'] && p['問題'] === r['問題'] ? '変わらない' : '変わった'), 番号: '指摘-' + r['番号'] };
  });
  for (const [fp, p] of prevRows) if (typeof fp === 'string' && !nowFp.has(fp)) stateRows.push({ 指紋: fp, 状態: 'なくなった', 番号: '指摘-' + p['番号'] });
  s['今回の状態']['指摘の状態'] = stateRows;
}

// ---- 形と工程の決まりを、書く前に通す ----
(async () => {
  const dirsForQuote = [process.cwd()];
  for (let d = path.dirname(path.resolve(outPath)); ; d = path.dirname(d)) { dirsForQuote.push(d); if (path.dirname(d) === d) break; }
  await enrich(result, dirsForQuote);
  if (errors.length) bail();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-test-cases-json-'));
  try {
    const tmpJson = path.join(tmpDir, 'テストケース.json');
    fs.writeFileSync(tmpJson, JSON.stringify(result, null, 2) + '\n');
    for (const e of validateFile(tmpJson)) err(e);
  } finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
  const base = path.basename(outPath);
  let b;
  try {
    const dirs = [process.cwd()];
    for (let d = path.dirname(path.resolve(outPath)); ; d = path.dirname(d)) { dirs.push(d); if (path.dirname(d) === d) break; }
    b = await checkBoundary(result, base, { baseDirs: dirs });
  } catch (e) { err(e.message); }
  if (b) for (const p of b.problems) err('違反: ' + p);
  if (errors.length) bail();
  const text = JSON.stringify(result, null, 2) + '\n';
  // 書く前に、今あるファイルと書く中身を比べる。同じ中身なら書かず、違う中身は --yes があるときだけ上書きする
  const current = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : null;
  if (current !== null && current !== text && !yes) { process.stdout.write('上書き: ' + outPath + '\n'); process.exit(3); }
  if (current !== text) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, text);
  }
  const count = {};
  for (const k of KINDS) count[k] = new Set(findingsOut.filter(r => r['種類'] === k).map(r => r['番号'])).size;
  process.stdout.write(JSON.stringify(Object.assign({ numbers, count, total: findingsOut.length, diff }, current === text ? { unchanged: true } : {})) + '\n');
})().catch(e => { process.stderr.write('失敗: ' + (e && e.message) + '\n'); process.exit(1); });
