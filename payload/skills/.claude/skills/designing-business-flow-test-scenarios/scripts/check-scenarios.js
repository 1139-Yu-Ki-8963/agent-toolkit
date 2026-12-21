#!/usr/bin/env node
// 目的: シナリオの JSON(シナリオ-<工程>.json)が、シナリオの決まり(すべてのシナリオが実在する出典を持つ、仮に決めた点がシナリオから指される、網羅の × の行が足りない箇所と指摘を持つ)に合うかを確かめる。
// 引数: "<シナリオの JSON のパス>" [--root "<業務の資料の相対パスを解くフォルダ>"](既定は今のフォルダ)
// 読むもの: 引数の JSON、JSON の `シナリオ[].出典` が指す業務の資料のファイル
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: validateScenarios(obj, root) は、外れの文字列の配列を返す(外れがなければ空の配列)
'use strict';
const fs = require('fs');
const path = require('path');
const { expectedFields } = require('./take-business.js');

const headingNames = (text) => {
  const names = new Set();
  for (const line of text.split(/\r?\n/)) {
    // 見出しは、行頭の 1〜6 個の「#」と空白に続く名前とする(出典の見出しの名前が、業務の資料にあるかを見るため)
    const m = line.match(/^#{1,6}\s+(.*?)\s*$/);
    if (m) names.add(m[1]);
  }
  return names;
};

function validateScenarios(obj, root) {
  const errors = [];
  const err = (p, m) => errors.push(`${p}: ${m}`);
  const scenarios = Array.isArray(obj && obj['シナリオ']) ? obj['シナリオ'] : [];
  if (scenarios.length === 0) err('シナリオ', '1 件もない');
  const cache = new Map();
  const load = (file) => {
    const full = path.resolve(root, file);
    if (!cache.has(full)) {
      let text = null;
      try { text = fs.readFileSync(full, 'utf8'); } catch { text = null; }
      // 行の数は、末尾の改行の分を 1 行に数えないため、末尾が改行のときは 1 を引く。
      cache.set(full, text === null ? null : { lines: text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0), headings: headingNames(text) });
    }
    return cache.get(full);
  };
  const names = new Set();
  const noBusiness = new Set();
  const allFiles = Array.isArray(obj && obj['業務の資料']) ? obj['業務の資料'] : [];
  const usedProvisional = new Set();
  scenarios.forEach((sc, i) => {
    const p = `シナリオ[${i}](${sc && sc.ID})`;
    if (names.has(sc['名前'])) err(`${p}.名前`, `名前が重複している: ${sc['名前']}`);
    names.add(sc['名前']);
    if (!Array.isArray(sc['出典']) || sc['出典'].length === 0) { err(`${p}.出典`, '出典がない'); return; }
    const stepSources = (Array.isArray(sc['流れ']) ? sc['流れ'] : []).map((st, j) => [st && st['出典'], `${p}.流れ[${j}].出典`]).filter(([s]) => s);
    sc['出典'].map((src, j) => [src, `${p}.出典[${j}]`]).concat(stepSources).forEach(([src, sp]) => {
      const info = load(src['ファイル']);
      if (!info) { err(`${sp}.ファイル`, `業務の資料を読めない: ${src['ファイル']}`); return; }
      if (src['見出し'] !== '(見出しの前)' && !info.headings.has(src['見出し'])) err(`${sp}.見出し`, `${src['ファイル']} に、この名前の見出しがない: ${src['見出し']}`);
      // 行の範囲は、「<開始行>-<終了行>」か「<行>」の形に限る(ファイルの行の数に入るかを、このあとの数で見るため)
      const m = String(src['行の範囲']).match(/^(\d+)(?:-(\d+))?$/);
      if (!m) { err(`${sp}.行の範囲`, `形が <開始行>-<終了行> か <行> でない: ${src['行の範囲']}`); return; }
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      if (a < 1 || b < a || b > info.lines) err(`${sp}.行の範囲`, `ファイルの行(1〜${info.lines})の外か、終了行が開始行より小さい: ${src['行の範囲']}`);
    });
    // 業務とドメインは、出典の業務の資料から決まった取り方で取った値と同じ(AI が名前を作らない)
    const want = expectedFields(root, sc, allFiles, Array.isArray(obj && obj['業務の指定']) ? obj['業務の指定'] : []);
    if (sc['業務'] !== want['業務']) err(`${p}.業務`, `出典から取った業務の名前(${want['業務']})と違う: ${JSON.stringify(sc['業務'])}`);
    if (sc['ドメイン'] !== want['ドメイン']) err(`${p}.ドメイン`, `出典から取ったドメインの名前(${JSON.stringify(want['ドメイン'])})と違う: ${JSON.stringify(sc['ドメイン'])}`);
    if (!want['取れた']) noBusiness.add(((sc['流れ'] && sc['流れ'][0] && sc['流れ'][0]['出典']) || sc['出典'][0])['ファイル']);
    for (const n of sc['仮の番号'] || []) usedProvisional.add(n);
  });
  const sections = (obj && obj['節']) || {};
  for (const row of sections['仮に決めた点'] || []) {
    if (!usedProvisional.has(row['番号'])) err(`節.仮に決めた点(仮-${row['番号']})`, 'どのシナリオからも指されていない');
  }
  const missing = new Map();
  for (const row of sections['足りない箇所'] || []) missing.set(row['名前'], row);
  for (const file of noBusiness) if (!missing.has(`業務の名前: ${file}`)) err(`節.足りない箇所(業務の名前: ${file})`, '見出しがなく業務の名前を取れないファイルなのに、足りない箇所の行がない');
  for (const row of sections['網羅'] || []) {
    if (row['網羅'] !== '×') continue;
    const hit = missing.get(`${row['種類']}: ${row['確かめるべきもの']}`);
    if (!hit) { err(`節.網羅(${row['確かめるべきもの']})`, '× の行に当たる足りない箇所の行がない(名前は「<種類>: <確かめるべきもの>」)'); continue; }
    if (!String(row['確かめていない理由']).includes(hit['指摘'])) err(`節.網羅(${row['確かめるべきもの']})`, `確かめていない理由が、足りない箇所の指摘(${hit['指摘']})を持たない`);
  }
  return errors;
}

module.exports = { validateScenarios };

if (require.main === module) {
  const args = process.argv.slice(2);
  let root = process.cwd();
  const i = args.indexOf('--root');
  if (i >= 0) { root = args[i + 1] || ''; args.splice(i, 2); }
  if (args.length !== 1 || !root) {
    process.stderr.write('理由: 引数が、node check-scenarios.js <シナリオの JSON のパス> [--root <フォルダ>] の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
    process.exit(2);
  }
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  } catch (e) {
    process.stderr.write(`理由: ${args[0]} を JSON として読めない(${e.code || e.message})\nユーザーが次にすること: JSON のパスと中身の書き方を確かめてから、もう一度実行する\n`);
    process.exit(1);
  }
  const errors = validateScenarios(obj, root);
  if (errors.length > 0) {
    process.stderr.write(`理由: シナリオの決まりから外れた箇所が ${errors.length} 件ある\n${errors.join('\n')}\nユーザーが次にすること: 上の行の箇所を直してから、もう一度実行する\n`);
    process.exit(1);
  }
  process.stdout.write(`問題なし: ${args[0]}\n`);
}
