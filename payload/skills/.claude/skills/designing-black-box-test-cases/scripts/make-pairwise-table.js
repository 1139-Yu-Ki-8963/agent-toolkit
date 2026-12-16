#!/usr/bin/env node
// 目的: 2 つの因子の値の組のすべてを覆う行の並びを、Markdown の表で出す。
// 引数: '<因子と水準の JSON>' か --input-file <JSON のファイル>
// 読むもの: --input-file で指定した JSON のファイル
// 書くもの: なし(表を標準出力に出す)
// 終了コード: 0 はすべての組を覆った表を出した。1 は覆えていない組がある。2 は入力の誤り
//
// 直交表の技法で、直交表の代わりに使うオールペア法の表を作る。2 つの因子の値の組のすべてを、少なくとも 1 回覆う行の並びを、Markdown の表で出す。
// 直交表と違い、組ごとに出る回数はそろわない。
// 使い方: node make-pairwise-table.js '<JSON>'   (JSON の形: {"parameters": {"<因子の名前>": ["<水準>", ...], ...}})
//         node make-pairwise-table.js --input-file <JSON のファイル>
// 終了コード: 0 はすべての 2 つの因子の値の組を覆った表を出した、1 は覆えていない組がある、2 は入力の誤り(標準エラーに「入力の誤り:」)。
'use strict';
const fs = require('fs');

function inputError(msg) { process.stderr.write('入力の誤り: ' + msg + '\n'); process.exit(2); }

function readInput(args) {
  if (args.length === 2 && args[0] === '--input-file') {
    try { return fs.readFileSync(args[1], 'utf8'); } catch (e) { inputError(args[1] + ' を読めない(' + e.code + ')'); }
  }
  if (args.length === 1 && args[0] !== '--input-file') return args[0];
  inputError('使い方: node make-pairwise-table.js \'<JSON>\' か node make-pairwise-table.js --input-file <JSON のファイル>');
}

function validate(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { inputError('JSON として読めない(' + e.message + ')'); }
  const params = data && data.parameters;
  if (!params || typeof params !== 'object' || Array.isArray(params)) inputError('入力は {"parameters": {"因子の名前": ["水準", ...]}} の形にする');
  const names = Object.keys(params);
  if (names.length < 2) inputError('因子は 2 つ以上にする');
  for (const n of names) {
    const vs = params[n];
    if (!Array.isArray(vs) || vs.length === 0) inputError('因子「' + n + '」の水準は、1 つ以上の値を持つ配列にする');
    const texts = vs.map(String);
    texts.forEach((v, i) => { if (texts.indexOf(v) !== i) inputError('因子「' + n + '」に、同じ水準 ' + JSON.stringify(v) + ' が 2 つ以上ある。水準は、因子の中で 1 回ずつにする'); });
  }
  return { names, values: names.map(n => params[n].map(String)) };
}

// 覆うべき組の鍵: 因子 i の水準 a と、因子 j の水準 b(i < j)
const key = (i, a, j, b) => i + ':' + a + '|' + j + ':' + b;

function allPairs(values) {
  const need = new Set();
  for (let i = 0; i < values.length; i++) for (let j = i + 1; j < values.length; j++)
    for (let a = 0; a < values[i].length; a++) for (let b = 0; b < values[j].length; b++) need.add(key(i, a, j, b));
  return need;
}

// 貪欲法で行を追加する。行ごとに、まだ覆っていない組を 1 つ選んで置き、残りの因子は、新しく覆う組が最も多い水準を選ぶ。
function build(values) {
  const need = allPairs(values);
  const rows = [];
  while (need.size) {
    const [first] = need;
    const [p, q] = first.split('|').map(s => s.split(':').map(Number));
    const row = new Array(values.length).fill(-1);
    row[p[0]] = p[1];
    row[q[0]] = q[1];
    for (let k = 0; k < values.length; k++) {
      if (row[k] !== -1) continue;
      let best = 0, bestGain = -1;
      for (let v = 0; v < values[k].length; v++) {
        let gain = 0;
        for (let m = 0; m < values.length; m++) {
          if (m === k || row[m] === -1) continue;
          if (need.has(m < k ? key(m, row[m], k, v) : key(k, v, m, row[m]))) gain++;
        }
        if (gain > bestGain) { best = v; bestGain = gain; }
      }
      row[k] = best;
    }
    for (let i = 0; i < values.length; i++) for (let j = i + 1; j < values.length; j++) need.delete(key(i, row[i], j, row[j]));
    rows.push(row);
  }
  return rows;
}

function uncovered(values, rows) {
  const need = allPairs(values);
  rows.forEach(r => { for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) need.delete(key(i, r[i], j, r[j])); });
  return need.size;
}

const cell = s => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const { names, values } = validate(readInput(process.argv.slice(2)));
const rows = build(values);
const lines = ['| No. | ' + names.map(cell).join(' | ') + ' |', '|---|' + names.map(() => '---|').join('')];
rows.forEach((r, n) => lines.push('| ' + (n + 1) + ' | ' + r.map((v, k) => cell(values[k][v])).join(' | ') + ' |'));
const full = values.reduce((x, v) => x * v.length, 1);
const miss = uncovered(values, rows);
lines.push('', '組み合わせ: ' + rows.length + ' 件(すべての組み合わせは ' + full + ' 件)');
lines.push(miss ? '覆えていない 2 つの因子の値の組: ' + miss + ' 件' : 'すべての 2 つの因子の値の組を、少なくとも 1 回覆っている。');
process.stdout.write(lines.join('\n') + '\n');
process.exit(miss ? 1 : 0);
