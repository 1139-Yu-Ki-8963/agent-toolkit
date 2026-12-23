#!/usr/bin/env node
// 目的: designing-business-flow-test-scenarios が書いたシナリオの JSON(シナリオ-結合.json か シナリオ-総合.json)から、write-test-cases-json.js に渡す部分の JSON を 1 つ書く。部分は、工程、テストベース(業務の資料)、シナリオのファイル、シナリオの JSON が持つ節(仮に決めた点、足りない箇所、テストベースへの指摘、読んだ範囲、見出しの分け方)を持ち、テストケースと、確かめる範囲と、テスト環境と、シナリオの JSON が持たない節(網羅、トレーサビリティ、テスト技法の選定、テストしない範囲)を持たない
// 引数: <シナリオの JSON のパス> <部分の JSON を書くパス> --chosen <調べた候補の選び方(scripts/select-candidates.mjs の出力の「選び方」)> [--prev <前の回のテストケースの JSON のパス>]
// 読むもの: 引数のシナリオの JSON と、check-scenarios-json.js と、--prev の JSON(あるときだけ。指摘の番号を前の回と同じにするため)
// 書くもの: 部分の JSON のファイル 1 つ(外れがあるときは何も書かない)。引数の JSON は書き換えない
// 終了コード: 0 は書けた(標準出力に「書いた:」で始まる 1 行を出す)。1 は外れがある(標準エラーに「理由:」と「ユーザーが次にすること:」の行)。2 は引数の誤り
// 部分の作り方: 節「今回の状態」は、欄「調べた候補」だけを持ち、値は引数 --chosen の値にする(シナリオの JSON の値は写さない。ほかの欄は write-test-cases-json.js が作る)。節「業務の資料への指摘」の行は、節「テストベースへの指摘」の行にし、欄「番号」を、欄 key(「新-<1000 + 番号>」)と欄 same(--prev の JSON に、同じファイル、行、問題の指摘があるときはその番号、ないときは 0)に替える(key に 1000 を足すのは、AI が書く指摘の材料の key「新-1」からと重ならないため)。
//   ほかの欄の「指摘-<番号>」は、欄「指摘」の値全体が「新-<1000 + 番号>」に、文の中が「指摘-新-<1000 + 番号>」になる(write-test-cases-json.js が、番号に置き換える)。節「読んだ範囲」の欄「見出しの分け方」は、節「見出しの分け方」にし、行の範囲は写さない。行の範囲を持たないシナリオの JSON は、外れとする。
// 使い方: 部分を write-test-cases-json.js の部分 1 に置く。前の回のテストケースの JSON があるときは、--prev を、この JSON と write-test-cases-json.js の両方に同じパスで渡す。
'use strict';
const fs = require('fs');
const path = require('path');
const { validateFile } = require('./check-scenarios-json.js');

const KEY_OFFSET = 1000;
const CHOSEN = ['候補がない', '依頼の文面で指定した', '前の回の選択を引き継いだ', '決まりを持つ候補のすべて', 'すべての候補'];

function stop(code, reason, next) {
  process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n');
  process.exit(code);
}

function toPart(S, scenarioPath, prev, chosen) {
  const prevRows = Array.isArray(prev && prev['節'] && prev['節']['テストベースへの指摘']) ? prev['節']['テストベースへの指摘'] : [];
  const sameOf = (r) => {
    const m = prevRows.find((p) => p && p['ファイル'] === r['ファイル'] && p['行'] === r['行'] && p['問題'] === r['問題']);
    return m && Number.isInteger(m['番号']) ? m['番号'] : 0;
  };
  const walk = (v, key) => {
    if (typeof v === 'string') return key === '指摘' && /^指摘-\d+$/.test(v) ? '新-' + (KEY_OFFSET + Number(v.slice(3))) : v.replace(/指摘-(\d+)/g, (s, n) => '指摘-新-' + (KEY_OFFSET + Number(n)));
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') // 識別、引用、指紋は、write-test-cases-json.js が作り直すので、部分に写さない
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !['識別', '引用', '指紋'].includes(k)).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  const N = JSON.parse(JSON.stringify(S['節']));
  const read = N['読んだ範囲'];
  // 行の範囲は、シナリオの JSON だけが持つ欄で、テストケースの JSON の節「見出しの分け方」には写さない
  // 置き場の並びは定義の順なので、ファイルごとに行の順にそろえる(工程の範囲の確かめは、行の範囲を持たない並びを、行の順として読む)
  const startOf = (r) => Number(String(r['行の範囲'] || '').split('-')[0]) || 0;
  const files = read['見出しの分け方'].map((r) => r['ファイル']);
  const headings = read['見出しの分け方'].slice().sort((a, b) => files.indexOf(a['ファイル']) - files.indexOf(b['ファイル']) || startOf(a) - startOf(b)).map(({ 行の範囲, ...rest }) => rest);
  const part = {
    工程: S['工程'],
    テストベース: S['業務の資料'].slice(),
    シナリオのファイル: path.basename(scenarioPath),
    節: {
      今回の状態: { 調べた候補: chosen },
      仮に決めた点: walk(N['仮に決めた点'], ''),
      足りない箇所: walk(N['足りない箇所'], ''),
      テストベースへの指摘: N['業務の資料への指摘'].map((r) => {
        const { 番号, ...rest } = r;
        return Object.assign({ key: '新-' + (KEY_OFFSET + 番号), same: sameOf(r) }, walk(rest, ''));
      }),
      読んだ範囲: { ファイル: read['ファイル'], 候補: walk(read['候補'], '') },
      見出しの分け方: walk(headings, ''),
    },
  };
  return part;
}

// 行の範囲を持たない見出しの行があるか(同じ名前の見出しを 1 行にまとめていた版のスキルが書いた JSON)
function lacksLineRange(S) {
  const rows = (((S && S['節']) || {})['読んだ範囲'] || {})['見出しの分け方'];
  return Array.isArray(rows) && rows.some((r) => !(r && typeof r['行の範囲'] === 'string' && r['行の範囲']));
}

module.exports = { toPart, lacksLineRange };

if (require.main === module) {
  const args = process.argv.slice(2);
  let prevPath = null;
  let chosen = null;
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--prev') { if (prevPath !== null || i + 1 >= args.length) { prevPath = ''; break; } prevPath = args[++i]; }
    else if (args[i] === '--chosen') chosen = args[++i] ?? '';
    else rest.push(args[i]);
  }
  if (rest.length !== 2 || prevPath === '' || !CHOSEN.includes(chosen)) stop(2, '引数が、node take-scenario-parts.js <シナリオの JSON のパス> <部分の JSON を書くパス> --chosen <' + CHOSEN.join('|') + '> [--prev <前の回のテストケースの JSON のパス>] の形でない', '引数をこの形にそろえて、もう一度実行する');
  let S;
  try { S = JSON.parse(fs.readFileSync(rest[0], 'utf8')); } catch (e) { stop(1, rest[0] + ' を JSON として読めない(' + (e.code || e.message) + ')', 'JSON のパスと中身の書き方を確かめてから、もう一度実行する'); }
  if (lacksLineRange(S)) stop(1, rest[0] + ' の節「読んだ範囲」の欄「見出しの分け方」に、行の範囲がない(古い版で作ったシナリオの JSON)', 'designing-business-flow-test-scenarios でシナリオを作り直してから、もう一度実行する');
  const bad = validateFile(rest[0]);
  if (bad.length) stop(1, rest[0] + ' が、シナリオの JSON の形から外れている(' + bad[0] + ')', 'designing-business-flow-test-scenarios で JSON を作り直してから、もう一度実行する');
  let prev = null;
  if (prevPath !== null) {
    try { prev = JSON.parse(fs.readFileSync(prevPath, 'utf8')); } catch (e) { stop(1, prevPath + ' を JSON として読めない(' + (e.code || e.message) + ')', '前の回のテストケースの JSON のパスを確かめてから、もう一度実行する'); }
  }
  fs.mkdirSync(path.dirname(path.resolve(rest[1])), { recursive: true });
  fs.writeFileSync(rest[1], JSON.stringify(toPart(S, rest[0], prev, chosen), null, 2) + '\n');
  process.stdout.write('書いた: ' + rest[1] + '(シナリオ ' + S['シナリオ'].length + ' 件)\n');
}
