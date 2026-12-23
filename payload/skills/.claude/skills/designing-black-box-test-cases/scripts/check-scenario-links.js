#!/usr/bin/env node
// 目的: 結合か総合のテストケースの JSON で、すべてのテストケースが、元のシナリオの JSON(トップの欄 シナリオのファイル が指すファイル)の中のシナリオの ID(欄「シナリオ」)と、そのシナリオの業務の名前(欄「業務」)を持ち、すべてのシナリオが、テストケースを 1 件以上持つかを確かめる。テストケースの件数と中身が、章「テストケースの単位」に合うかも確かめる。シナリオの JSON の決めごと「テストの種類」が「シナリオテストだけ」のときは、テストの種類「インターフェーステスト」のテストケースを外れにする。単体の JSON(シナリオのファイルを持たない)は、シナリオを持たないことだけを確かめる
// 引数: <テストケースの JSON のパス> [--only <シナリオの ID をカンマで区切った並び>]。--only があるときは、その ID のシナリオだけを確かめの対象にする
// 読むもの: 引数の JSON と、そのトップの欄 シナリオのファイル が指す、同じフォルダのシナリオの JSON と、check-scenarios-json.js と、pick-base-route.js
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: check(obj, scenarioObj, only) は、外れの文字列の配列を返す(外れがなければ空の配列)。scenarioObj は、シナリオの JSON を読んだ値(結合と総合のとき)
'use strict';
const fs = require('fs');
const path = require('path');
const { pickBaseRoute, scenarioTestsOnly } = require('./pick-base-route.js');

const KINDS = ['きっかけ', '渡すデータ', '連携先の更新'];
const KIND_RE = /^(?:画面の外:\s*)?(きっかけ|渡すデータ|連携先の更新): /;
const FAILURE = '失敗の扱い：';
const expected = (tc) => (Array.isArray(tc['手順']) ? tc['手順'] : []).map((x) => String((x && x['期待結果']) || '')).filter(Boolean);

// テストケースの件数と中身が、references/シナリオからのテストケースの作り方.md の章「テストケースの単位」に合うかを確かめる
function checkUnits(obj, scenarioObj, scenarios, targets) {
  const errors = [];
  const cases = obj['テストケース'].filter((tc) => tc && typeof tc === 'object');
  if (scenarioTestsOnly(scenarioObj)) {
    for (const tc of cases) if (tc['テストの種類'] === 'インターフェーステスト') errors.push(`テストケース ${tc.ID}: 決めごと「テストの種類」が「シナリオテストだけ」なので、インターフェーステストを作らない。欄「テストの種類」をシナリオテストにする`);
  }
  const rows = (obj['節'] && obj['節']['仮に決めた点']) || [];
  // 資料に無いことを置いた仮に決めた点は、シナリオの ID と、「」で囲んだ語の両方を持つ
  const tentative = (id, word) => rows.some((r) => {
    const text = [r['テストベースのどこが読めなかったか'], r['仮に決めた中身']].join(' ');
    return new RegExp(id + '(?!\\d)').test(text) && text.includes('「' + word + '」');
  });
  const assigned = new Map(pickBaseRoute({ シナリオ: scenarios, テストの決めごと: scenarioObj && scenarioObj['テストの決めごと'] })['シナリオ'].map((r) => [r.ID, r]));
  // 固有の段はシナリオの全件から決め、確かめるのは対象のシナリオだけにする
  for (const sc of targets) {
    if (!sc) continue;
    const mine = cases.filter((tc) => tc['シナリオ'] === sc.ID);
    if (mine.length === 0) continue; // 0 件は check が挙げる
    const ids = mine.map((tc) => tc.ID).join('、');
    if (obj['工程'] === '総合') {
      if (mine.length !== 1) errors.push(`テストケース ${ids}: シナリオ ${sc.ID} のテストケースが ${mine.length} 件。総合は 1 シナリオに 1 件にまとめる`);
      const texts = mine.flatMap(expected);
      for (const c of sc['条件'] || []) {
        if (!texts.some((t) => t.includes(c['値'])) && !tentative(sc.ID, c['名前'])) errors.push(`テストケース ${ids}: 条件「${c['名前']}」の値「${c['値']}」の言葉を持つ期待結果がない。条件の値で変わる値の期待結果を書くか、資料に無いときは ${sc.ID} と「${c['名前']}」を持つ仮に決めた点を置く`);
      }
    } else if (sc['区分'] === '内部結合') {
      const want = assigned.get(sc.ID)['テストする対象'];
      for (const t of want) {
        const n = mine.filter((tc) => tc['対象'] === t).length;
        if (n !== 1) errors.push(`テストケース ${ids}: シナリオ ${sc.ID} の「${t}」を対象にするテストケースが ${n} 件。欄「対象」をこの字にして 1 件にする`);
      }
      for (const tc of mine) if (!want.includes(tc['対象'])) errors.push(`テストケース ${tc.ID}: 対象「${tc['対象']}」は、シナリオ ${sc.ID} でテストケースにする段でない。このテストケースを消し、済んでいる段は事前のデータに書く(テストケースにする対象: ${want.join('、')})`);
    } else if (sc['区分'] === '外部結合') {
      const normal = mine.filter((tc) => !String(tc['対象']).startsWith(FAILURE));
      const failure = mine.length - normal.length;
      if (normal.length !== 1) errors.push(`テストケース ${ids}: シナリオ ${sc.ID} の正常のテストケースが ${normal.length} 件。外部結合は連携 1 本に 1 件にする`);
      if (failure > 1) errors.push(`テストケース ${ids}: シナリオ ${sc.ID} の失敗の扱いのテストケースが ${failure} 件。1 件にまとめる`);
      if (failure === 0 && !tentative(sc.ID, '失敗の扱い')) errors.push(`テストケース ${ids}: 失敗の扱いのテストケースがない。対象を「${FAILURE}<流れ>」にした 1 件を作るか、資料に無いときは ${sc.ID} と「失敗の扱い」を持つ仮に決めた点を置く`);
      const kinds = new Set(normal.flatMap(expected).map((t) => (t.match(KIND_RE) || [])[1]));
      for (const k of KINDS) if (normal.length && !kinds.has(k) && !tentative(sc.ID, k)) errors.push(`テストケース ${ids}: 「${k}: 」で始まる期待結果がない。期待結果を書くか、資料に無いときは ${sc.ID} と「${k}」を持つ仮に決めた点を置く`);
    }
  }
  const byText = new Map();
  for (const tc of cases) {
    const key = [...new Set(expected(tc))].sort().join('\n');
    if (!key) continue;
    const other = byText.get(key);
    if (other && other['シナリオ'] !== tc['シナリオ']) errors.push(`テストケース ${tc.ID}: 期待結果の文が、別のシナリオのテストケース ${other.ID} と全部同じ。そのシナリオで違う値を期待結果に書くか、同じことを確かめるならまとめ方を直す`);
    else byText.set(key, tc);
  }
  return errors;
}

function check(obj, scenarioObj, only) {
  const errors = [];
  if (!obj || typeof obj !== 'object') return ['(全体): オブジェクトでない'];
  const cases = Array.isArray(obj['テストケース']) ? obj['テストケース'] : [];
  if (obj['工程'] === '単体') {
    if ('シナリオのファイル' in obj) errors.push('シナリオのファイル: 単体の JSON は、シナリオのファイルを持たない');
    for (const [i, tc] of cases.entries()) {
      if (tc && typeof tc === 'object' && 'シナリオ' in tc) errors.push(`テストケース[${i}].シナリオ: 単体のテストケースは、シナリオを持たない`);
      if (tc && typeof tc === 'object' && '業務' in tc) errors.push(`テストケース[${i}].業務: 単体のテストケースは、業務を持たない`);
    }
    return errors;
  }
  if (typeof obj['シナリオのファイル'] !== 'string' || obj['シナリオのファイル'] === '') return ['シナリオのファイル: 結合と総合の JSON は、元のシナリオの JSON のファイル名を持つ'];
  const scenarios = scenarioObj && Array.isArray(scenarioObj['シナリオ']) ? scenarioObj['シナリオ'] : [];
  if (scenarios.length === 0) errors.push(`シナリオのファイル ${obj['シナリオのファイル']}: シナリオを 1 件以上持つ JSON として読めない`);
  if (scenarioObj && scenarioObj['工程'] !== obj['工程']) errors.push(`シナリオのファイル ${obj['シナリオのファイル']}: 工程が「${scenarioObj['工程']}」で、テストケースの JSON の工程「${obj['工程']}」と違う`);
  const ids = new Set(scenarios.map((s) => s && s.ID));
  let targets = scenarios;
  if (only !== undefined) {
    if (only.length === 0) errors.push('--only: シナリオの ID の並びが空。確かめるシナリオの ID をカンマで区切って渡す');
    for (const id of only) if (!ids.has(id)) errors.push(`--only: シナリオの JSON ${obj['シナリオのファイル']} にない ID: ${id}`);
    targets = scenarios.filter((s) => s && only.includes(s.ID));
  }
  const used = new Set();
  for (const tc of cases) {
    const id = tc && tc.ID;
    if (!tc || typeof tc['シナリオ'] !== 'string' || tc['シナリオ'] === '') errors.push(`テストケース ${id}.シナリオ: 欄がない`);
    else if (!ids.has(tc['シナリオ'])) errors.push(`テストケース ${id}.シナリオ: シナリオの JSON ${obj['シナリオのファイル']} にない ID: ${tc['シナリオ']}`);
    else {
      used.add(tc['シナリオ']);
      const sc = scenarios.find((s) => s && s.ID === tc['シナリオ']);
      if (tc['シナリオの識別'] !== sc['識別']) errors.push(`テストケース ${id}.シナリオの識別: シナリオ ${tc['シナリオ']} の識別 ${sc['識別']} と違う(${JSON.stringify(tc['シナリオの識別'])})`);
      if (typeof tc['業務'] !== 'string' || tc['業務'] === '') errors.push(`テストケース ${id}.業務: 欄がない(シナリオ ${tc['シナリオ']} の業務「${sc['業務']}」を写す)`);
      else if (tc['業務'] !== sc['業務']) errors.push(`テストケース ${id}.業務: 「${tc['業務']}」が、シナリオ ${tc['シナリオ']} の業務「${sc['業務']}」と違う`);
    }
  }
  if (cases.length > 0) {
    for (const s of targets) if (s && !used.has(s.ID)) errors.push(`シナリオ ${s.ID}: 属するテストケースが 0 件`);
    errors.push(...checkUnits(obj, scenarioObj, scenarios, targets));
  }
  return errors;
}

module.exports = { check };

if (require.main === module) {
  const args = process.argv.slice(2);
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
  const withOnly = args.length === 3 && args[1] === '--only';
  if (args.length !== 1 && !withOnly) stop(2, '引数が、node check-scenario-links.js <テストケースの JSON のパス> [--only <シナリオの ID の並び>] の形でない', '引数をこの形にそろえて、もう一度実行する');
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  } catch (e) {
    stop(1, `${args[0]} を JSON として読めない(${e.code || e.message})`, 'JSON のパスと中身の書き方を確かめてから、もう一度実行する');
  }
  let scenarioObj = null;
  const errors = [];
  if (obj && obj['工程'] !== '単体' && typeof obj['シナリオのファイル'] === 'string' && obj['シナリオのファイル'] !== '') {
    const sp = path.join(path.dirname(path.resolve(args[0])), obj['シナリオのファイル']);
    try {
      scenarioObj = JSON.parse(fs.readFileSync(sp, 'utf8'));
      for (const e of require('./check-scenarios-json.js').validateFile(sp)) errors.push(`シナリオの JSON ${sp} が形を満たさない: ${e}`);
    } catch (e) {
      errors.push(`シナリオの JSON ${sp} を読めない(${e.code || e.message})`);
    }
  }
  const only = withOnly ? args[2].split(',').map((x) => x.trim()).filter(Boolean) : undefined;
  errors.push(...check(obj, scenarioObj, only));
  if (errors.length > 0) stop(1, 'テストケースとシナリオのつながりに外れが ' + errors.length + ' 件ある\n' + errors.join('\n'), '上の行の箇所を直してから、もう一度実行する');
  process.stdout.write(`問題なし: ${args[0]}\n`);
}
