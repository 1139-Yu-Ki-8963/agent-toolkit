#!/usr/bin/env node
// 目的: テストが JS で組み立てたテストケースの JSON に、スクリプトが作る欄(識別、シナリオの識別、引用、指摘の識別コード、指摘の状態)を追加し、形のファイルの形にそろえる。
// 引数: なし(require して使う)
// 読むもの: ../shared/まとめ.sql/テストケース.sql
// 書くもの: なし
// 終了コード: 0 は読み込めた(直接は実行しない)
// export: refreshIdentities(J) は、識別を今の中身から作り直した J を返す。refreshScenarioIdentities(S) は、シナリオの JSON の識別を作り直す。enrichCases(J, シナリオの JSON) は、引用、指紋、指摘の状態も足した J を返す。fingerprintOf(ファイル, 引用) は、指紋の値を返す
'use strict';
const crypto = require('crypto');
const { assignIdentities } = require('./テストケースの確かめ.js');
const scenarioLib = require('../../../共通/scripts/shared/確かめる.mjs');

const A = (v) => (Array.isArray(v) ? v : []);
// ../共通/scripts/fingerprint.mjs の fileQuote/v1 と同じ作り方(テストのデータを作るために、CommonJS で書き直した写し)
const fingerprintOf = (file, quote) => 'fileQuote/v1:' + crypto.createHash('sha256').update(String(file).replace(/\\/g, '/') + '\n' + String(quote).replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 32);
const withFirst = (o, first) => { const r = {}; for (const k of first) if (k in o) r[k] = o[k]; for (const k of Object.keys(o)) if (!(k in r)) r[k] = o[k]; return r; };

function refreshIdentities(J) {
  const ids = assignIdentities(J['テストケース'], 'テストケース');
  J['テストケース'] = J['テストケース'].map((t, i) => withFirst({ ...t, 識別: ids[i] }, ['ID', '識別']));
  const s = J['節'];
  const pi = assignIdentities(s['仮に決めた点'], '仮');
  s['仮に決めた点'] = s['仮に決めた点'].map((r, i) => withFirst({ ...r, 識別: pi[i] }, ['番号', '識別']));
  const ci = assignIdentities(s['読んだ範囲']['候補'], '候補');
  s['読んだ範囲']['候補'] = s['読んだ範囲']['候補'].map((r, i) => withFirst({ ...r, 識別: ci[i] }, ['番号', '識別']));
  const rules = A(s['トレーサビリティ']).map((r) => r['決まり']).filter(Boolean);
  const ri = assignIdentities(rules, '決まり');
  let k = 0;
  s['トレーサビリティ'] = A(s['トレーサビリティ']).map((r) => (r['決まり'] ? { ...r, 決まり: withFirst({ ...r['決まり'], 識別: ri[k++] }, ['番号', '識別']) } : r));
  const fi = assignIdentities(s['テストベースへの指摘'], '指摘');
  s['テストベースへの指摘'] = s['テストベースへの指摘'].map((r, i) => withFirst({ ...r, 識別: fi[i] }, ['番号', '識別']));
  return J;
}

function enrichCases(J, scenarioObj) {
  const s = J['節'];
  const scIdent = Object.fromEntries(A(scenarioObj && scenarioObj['シナリオ']).map((x) => [x.ID, x['識別']]));
  J['テストケース'] = J['テストケース'].map((t) => (t['シナリオ'] && scIdent[t['シナリオ']] ? { ...t, シナリオの識別: scIdent[t['シナリオ']] } : t));
  s['テストベースへの指摘'] = s['テストベースへの指摘'].map((r) => {
    const q = r['引用'] || (r['場所'].length > 40 ? r['場所'].slice(0, 40) : r['場所']);
    return { ...r, 引用: q, 指紋: { 'fileQuote/v1': fingerprintOf(r['ファイル'], q) } };
  });
  refreshIdentities(J);
  s['今回の状態']['指摘の状態'] = [
    ...s['テストベースへの指摘'].filter((r) => A(s['今回の状態']['増えた指摘']).includes('指摘-' + r['番号'])).map((r) => ({ 指紋: r['指紋']['fileQuote/v1'], 状態: '新しく出た', 番号: '指摘-' + r['番号'] })),
    ...s['テストベースへの指摘'].filter((r) => A(s['今回の状態']['残った指摘']).includes('指摘-' + r['番号'])).map((r) => ({ 指紋: r['指紋']['fileQuote/v1'], 状態: '変わらない', 番号: '指摘-' + r['番号'] })),
  ];
  return J;
}

// シナリオの JSON の識別を今の中身から作り直す
function refreshScenarioIdentities(S) {
  const ids = scenarioLib.assignIdentities(S['シナリオ'], 'シナリオ');
  S['シナリオ'] = S['シナリオ'].map((x, i) => ({ ...x, 識別: ids[i] }));
  return S;
}

module.exports = { refreshIdentities, refreshScenarioIdentities, enrichCases, fingerprintOf };
