#!/usr/bin/env node
// 目的: 結合か総合のテストケースの JSON で、すべてのテストケースが、同じ JSON のシナリオの ID(欄「シナリオ」)を持ち、すべてのシナリオが、テストケースを 1 件以上持つかを確かめる。単体の JSON(シナリオを持たない)は、確かめずに通す
// 引数: <テストケースの JSON のパス>
// 読むもの: 引数の JSON
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: check(obj) は、外れの文字列の配列を返す(外れがなければ空の配列)
'use strict';
const fs = require('fs');

function check(obj) {
  const errors = [];
  if (!obj || typeof obj !== 'object') return ['(全体): オブジェクトでない'];
  if (obj['工程'] === '単体') {
    if ('シナリオ' in obj) errors.push('シナリオ: 単体の JSON は、シナリオを持たない');
    for (const [i, tc] of (obj['テストケース'] || []).entries()) if ('シナリオ' in tc) errors.push(`テストケース[${i}].シナリオ: 単体のテストケースは、シナリオを持たない`);
    return errors;
  }
  const scenarios = Array.isArray(obj['シナリオ']) ? obj['シナリオ'] : [];
  if (scenarios.length === 0) errors.push('シナリオ: 結合と総合の JSON は、シナリオを 1 件以上持つ');
  const ids = new Set(scenarios.map((s) => s && s.ID));
  const used = new Set();
  for (const tc of Array.isArray(obj['テストケース']) ? obj['テストケース'] : []) {
    const id = tc && tc.ID;
    if (!tc || typeof tc['シナリオ'] !== 'string' || tc['シナリオ'] === '') errors.push(`テストケース ${id}.シナリオ: 欄がない`);
    else if (!ids.has(tc['シナリオ'])) errors.push(`テストケース ${id}.シナリオ: JSON のシナリオにない ID: ${tc['シナリオ']}`);
    else used.add(tc['シナリオ']);
  }
  if (Array.isArray(obj['テストケース']) && obj['テストケース'].length > 0) {
    for (const s of scenarios) if (s && !used.has(s.ID)) errors.push(`シナリオ ${s.ID}: 属するテストケースが 0 件`);
  }
  return errors;
}

module.exports = { check };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    process.stderr.write('理由: 引数が、node check-scenario-links.js <テストケースの JSON のパス> の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
    process.exit(2);
  }
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  } catch (e) {
    process.stderr.write(`理由: ${args[0]} を JSON として読めない(${e.code || e.message})\nユーザーが次にすること: JSON のパスと中身の書き方を確かめてから、もう一度実行する\n`);
    process.exit(1);
  }
  const errors = check(obj);
  if (errors.length > 0) {
    process.stderr.write('理由: テストケースとシナリオのつながりに外れが ' + errors.length + ' 件ある\n' + errors.join('\n') + '\nユーザーが次にすること: 上の行の箇所を直してから、もう一度実行する\n');
    process.exit(1);
  }
  process.stdout.write(`問題なし: ${args[0]}\n`);
}
