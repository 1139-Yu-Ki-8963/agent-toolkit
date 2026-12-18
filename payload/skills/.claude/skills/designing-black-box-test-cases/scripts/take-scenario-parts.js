#!/usr/bin/env node
// 目的: designing-business-flow-test-scenarios が書いた、シナリオ入りのテストケースの JSON(結合か総合)から、write-test-cases-json.js に渡す部分の JSON を 1 つ書く。部分は、トップの欄とシナリオと節を持ち、テストケースを持たない
// 引数: <シナリオ入りのテストケースの JSON のパス> <部分の JSON を書くパス>
// 読むもの: 引数の JSON と、check-test-cases-json.js
// 書くもの: 部分の JSON のファイル 1 つ(外れがあるときは何も書かない)。引数の JSON は書き換えない
// 終了コード: 0 は書けた(標準出力に「書いた:」で始まる 1 行を出す)。1 は外れがある(標準エラーに「理由:」と「ユーザーが次にすること:」の行)。2 は引数の誤り
// 部分の作り方: 節「今回の状態」は、欄「調べた候補」だけを残す(ほかの欄は write-test-cases-json.js が作る)。節「テストベースへの指摘」の行は、欄「番号」を、欄 key(「新-<番号>」)と欄 same(元の番号)に替える。
//   ほかの欄の「指摘-<番号>」は、欄「指摘」の値全体が「新-<番号>」に、文の中が「指摘-新-<番号>」になる(write-test-cases-json.js が、番号に置き換える)。
// 使い方: 部分を write-test-cases-json.js の部分 1 に置き、--prev に、前の回のテストケースの JSON か、前の回がなければ、この JSON を渡す(指摘と仮に決めた点の番号が変わらない)。
'use strict';
const fs = require('fs');
const path = require('path');
const { validate } = require('./check-test-cases-json.js');

function stop(code, reason, next) {
  process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n');
  process.exit(code);
}

function toPart(J) {
  const part = JSON.parse(JSON.stringify(J));
  delete part['テストケース'];
  const st = part['節']['今回の状態'];
  part['節']['今回の状態'] = { 調べた候補: st['調べた候補'] };
  const walk = (v, key) => {
    if (typeof v === 'string') return key === '指摘' && /^指摘-\d+$/.test(v) ? v.replace('指摘-', '新-') : v.replace(/指摘-(\d+)/g, '指摘-新-$1');
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  for (const k of Object.keys(part['節'])) {
    if (k === '今回の状態') continue;
    if (k === 'テストベースへの指摘') part['節'][k] = part['節'][k].map((r) => { const { 番号, ...rest } = r; return Object.assign({ key: '新-' + 番号, same: 番号 }, walk(rest, '')); });
    else part['節'][k] = walk(part['節'][k], k);
  }
  return part;
}

module.exports = { toPart };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 2) stop(2, '引数が、node take-scenario-parts.js <シナリオ入りのテストケースの JSON のパス> <部分の JSON を書くパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
  let J;
  try { J = JSON.parse(fs.readFileSync(args[0], 'utf8')); } catch (e) { stop(1, args[0] + ' を JSON として読めない(' + (e.code || e.message) + ')', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する'); }
  const bad = validate(J);
  if (bad.length) stop(1, args[0] + ' が、テストケースの JSON の形から外れている(' + bad[0] + ')', 'designing-business-flow-test-scenarios で JSON を作り直してから、もう一度実行する');
  if (J['工程'] !== '結合' && J['工程'] !== '総合') stop(1, args[0] + ' の工程が「' + J['工程'] + '」で、結合でも総合でもない', '結合か総合の、シナリオ入りの JSON を渡して、もう一度実行する');
  if (!Array.isArray(J['シナリオ']) || J['シナリオ'].length === 0) stop(1, args[0] + ' が、シナリオを持たない', 'designing-business-flow-test-scenarios で、この工程のシナリオを作ってから、もう一度実行する');
  fs.mkdirSync(path.dirname(path.resolve(args[1])), { recursive: true });
  fs.writeFileSync(args[1], JSON.stringify(toPart(J), null, 2) + '\n');
  process.stdout.write('書いた: ' + args[1] + '(シナリオ ' + J['シナリオ'].length + ' 件)\n');
}
