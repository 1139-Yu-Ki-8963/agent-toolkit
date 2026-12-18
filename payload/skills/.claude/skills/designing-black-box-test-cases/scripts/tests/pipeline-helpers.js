#!/usr/bin/env node
// 目的: テストが、スキルの手順 6-4 で AI が書く「テストケースの部分」の JSON を、scenario-fixtures.js のテストケースの JSON から作るために使う
// 引数: なし(require して使う)
// 読むもの: なし
// 書くもの: なし
// 終了コード: 0 は出せた
// export: casesPart(J) は、J のテストケースと、節「網羅」「トレーサビリティ」「テスト技法の選定」「テストしない範囲」と、確かめる範囲と、テスト環境を持つ部分を返す。シナリオの JSON から来た指摘への参照(指摘-<番号>)は、take-scenario-parts.js が振る key に合わせて、新-<1000 + 番号> に書き換える
'use strict';

const KEY_OFFSET = 1000;

function viaKey(v, field) {
  if (typeof v === 'string') return field === '指摘' && /^指摘-\d+$/.test(v) ? '新-' + (KEY_OFFSET + Number(v.slice(3))) : v.replace(/指摘-(\d+)/g, (s, n) => '指摘-新-' + (KEY_OFFSET + Number(n)));
  if (Array.isArray(v)) return v.map((x) => viaKey(x, field));
  // スクリプトが作る欄(識別、シナリオの識別)は、部分に書かない
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !['識別', 'シナリオの識別'].includes(k)).map(([k, x]) => [k, viaKey(x, k)]));
  return v;
}

function casesPart(J) {
  const N = J.節;
  return viaKey({
    確かめる範囲: J.確かめる範囲,
    テスト環境: J.テスト環境,
    テストケース: J.テストケース,
    節: { 網羅: N.網羅, トレーサビリティ: N.トレーサビリティ, テスト技法の選定: N.テスト技法の選定, テストしない範囲: N.テストしない範囲 },
  }, '');
}

module.exports = { casesPart };
