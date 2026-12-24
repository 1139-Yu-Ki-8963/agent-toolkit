#!/usr/bin/env node
// 目的: 内部結合のシナリオについて、業務ごとの基本の経路のシナリオと、シナリオごとのテストケースにする段(固有の段)を決める。決め方は references/シナリオからのテストケースの作り方.md の章「テストケースの単位」
// 引数: <シナリオの JSON のパス> <結果の JSON を書くパス>
// 読むもの: 引数のシナリオの JSON
// 書くもの: 結果の JSON のファイル 1 つ({業務: [{業務, 基本の経路}], シナリオ: [{ID, 業務, 基本の経路か, テストする対象, 済んでいる段: {"<対象>": [その対象より前の段の名前]}}]})。シナリオの JSON の決めごと「テストの種類」が「シナリオテストだけ」のときは、段ごとに分けず、1 シナリオを流れの 1 件にする
// 終了コード: 0 は書けた。1 は JSON を読めないか、書けない。2 は引数の誤り
// export: pickBaseRoute(シナリオの JSON) は、上の結果の値を返す。scenarioTestsOnly(シナリオの JSON) は、決めごと「テストの種類」が「シナリオテストだけ」かを返す
'use strict';
const fs = require('fs');
const path = require('path');

const A = (v) => (Array.isArray(v) ? v : []);
const number = (s) => Number((String(s.ID).match(/\d+/) || ['0'])[0]);
const stepTarget = (d) => d['種類'] + '：' + d['名前'];

const scenarioTestsOnly = (S) => A(S && S['テストの決めごと']).some((r) => r && r['決めごと'] === 'テストの種類' && r['値'] === 'シナリオテストだけ');

function pickBaseRoute(scenarioObj) {
  const whole = scenarioTestsOnly(scenarioObj);
  const internal = A(scenarioObj && scenarioObj['シナリオ']).filter((s) => s && s['区分'] === '内部結合').sort((a, b) => number(a) - number(b));
  const businesses = [...new Set(internal.map((s) => s['業務']))];
  const result = { 業務: [], シナリオ: [] };
  for (const business of businesses) {
    const list = internal.filter((s) => s['業務'] === business);
    const base = list.find((s) => s['種類'] === '主要') || list[0];
    const baseNames = new Set(A(base['流れ']).map((d) => d['名前']));
    const taken = new Set();
    result['業務'].push({ 業務: business, 基本の経路: base.ID });
    for (const s of [base, ...list.filter((x) => x !== base)]) {
      const targets = [];
      // 対象ごとの、流れの中でその対象より前にある段の名前
      const done = {};
      const before = [];
      for (const d of A(s['流れ'])) {
        const name = d['名前'];
        if (before.includes(name)) continue;
        if (!whole && !((s !== base && baseNames.has(name)) || taken.has(name))) {
          targets.push(stepTarget(d));
          done[stepTarget(d)] = before.slice();
          taken.add(name);
        }
        before.push(name);
      }
      if (whole) targets.push(A(s['流れ']).map(stepTarget).join('→'));
      // 担当する段が 0 のシナリオは、終わりの状態を確かめる件を 1 件だけ作る
      else if (targets.length === 0) targets.push('終わりの状態：' + s['名前']);
      const last = targets[targets.length - 1];
      if (!(last in done)) done[last] = whole ? [] : before.slice();
      result['シナリオ'].push({ ID: s.ID, 業務: business, 基本の経路か: s === base, テストする対象: targets, 済んでいる段: done });
    }
  }
  result['シナリオ'].sort((a, b) => number(a) - number(b));
  return result;
}

module.exports = { pickBaseRoute, scenarioTestsOnly };

if (require.main === module) {
  const args = process.argv.slice(2);
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
  if (args.length !== 2) stop(2, '引数が、node pick-base-route.js <シナリオの JSON のパス> <結果の JSON を書くパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
  try {
    const result = pickBaseRoute(JSON.parse(fs.readFileSync(args[0], 'utf8')));
    fs.mkdirSync(path.dirname(path.resolve(args[1])), { recursive: true });
    fs.writeFileSync(args[1], JSON.stringify(result, null, 2) + '\n');
  } catch (e) {
    stop(1, `${args[0]} から ${args[1]} を書けない(${e.code || e.message})`, 'パスと JSON の中身を確かめてから、もう一度実行する');
  }
  process.stdout.write(`書いた: ${args[1]}\n`);
}
