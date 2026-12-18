#!/usr/bin/env node
// 目的: 結合か総合のテストケースの JSON で、すべてのテストケースが、元のシナリオの JSON(トップの欄 シナリオのファイル が指すファイル)の中のシナリオの ID(欄「シナリオ」)と、そのシナリオの業務の名前(欄「業務」)を持ち、すべてのシナリオが、テストケースを 1 件以上持つかを確かめる。単体の JSON(シナリオのファイルを持たない)は、シナリオを持たないことだけを確かめる
// 引数: <テストケースの JSON のパス>
// 読むもの: 引数の JSON と、そのトップの欄 シナリオのファイル が指す、同じフォルダのシナリオの JSON と、check-scenarios-json.js
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: check(obj, scenarioObj) は、外れの文字列の配列を返す(外れがなければ空の配列)。scenarioObj は、シナリオの JSON を読んだ値(結合と総合のとき)
'use strict';
const fs = require('fs');
const path = require('path');

function check(obj, scenarioObj) {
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
    for (const s of scenarios) if (s && !used.has(s.ID)) errors.push(`シナリオ ${s.ID}: 属するテストケースが 0 件`);
  }
  return errors;
}

module.exports = { check };

if (require.main === module) {
  const args = process.argv.slice(2);
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
  if (args.length !== 1) stop(2, '引数が、node check-scenario-links.js <テストケースの JSON のパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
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
  errors.push(...check(obj, scenarioObj));
  if (errors.length > 0) stop(1, 'テストケースとシナリオのつながりに外れが ' + errors.length + ' 件ある\n' + errors.join('\n'), '上の行の箇所を直してから、もう一度実行する');
  process.stdout.write(`問題なし: ${args[0]}\n`);
}
