#!/usr/bin/env node
// 目的: take-scenario-parts.js が、シナリオの JSON から、シナリオのファイルと業務の資料とシナリオの JSON が持つ節を持つ部分の JSON を書き、--prev に前の回のテストケースの JSON を渡すと指摘の番号が前の回と同じになることと、形が外れたシナリオの JSON では書かずに止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../take-scenario-parts.js、../write-test-cases-json.js、./scenario-fixtures.js、./受注の見本/シナリオ-結合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { scenarioJson, withCases } = require('./scenario-fixtures.js');
const { casesPart } = require('./pipeline-helpers.js');

const { argv } = require('./呼び方.mjs');
const writer = path.join(__dirname, '..', 'write-test-cases-json.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'take-scn-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// シナリオの JSON の指摘が指すテストベースのファイルを、引用の行に引用の文を置いて作る(スクリプトが、ファイルの行から引用を作るため)
const writeDocs = (dir, rows) => {
  const lines = new Map();
  for (const r of rows) {
    const l = lines.get(r['ファイル']) || [];
    while (l.length < 60) l.push('テストベースの ' + (l.length + 1) + ' 行目の文');
    l[r['行'] - 1] = r['引用'];
    lines.set(r['ファイル'], l);
  }
  for (const [f, l] of lines) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), l.join('\n') + '\n'); }
};
const put = (name, o) => { const p = path.join(tmp, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); if (o && o['節'] && Array.isArray(o['節']['業務の資料への指摘'])) writeDocs(path.dirname(p), o['節']['業務の資料への指摘']); return p; };
const run = (...a) => spawnSync(process.execPath, argv(path.join(__dirname, '..'), 'take-scenario-parts.js', a), { encoding: 'utf8' });

test('シナリオの JSON から、工程、テストベース、シナリオのファイル、シナリオの JSON が持つ節だけを持つ部分を書く。テストケース、シナリオの配列、網羅、確かめる範囲は持たない', () => {
  const src = put('シナリオ-結合.json', scenarioJson('結合'));
  const part = path.join(tmp, 'p', 'part.json');
  const r = run(src, part, '--chosen', '依頼の文面で指定した');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^書いた: /);
  const P = JSON.parse(fs.readFileSync(part, 'utf8'));
  assert.deepEqual(Object.keys(P).sort(), ['シナリオのファイル', 'テストベース', '工程', '節'].sort());
  assert.equal(P.シナリオのファイル, 'シナリオ-結合.json');
  assert.deepEqual(P.テストベース, scenarioJson('結合').業務の資料);
  assert.deepEqual(Object.keys(P.節).sort(), ['今回の状態', '仮に決めた点', '足りない箇所', 'テストベースへの指摘', '読んだ範囲', '見出しの分け方'].sort());
  assert.deepEqual(Object.keys(P.節.今回の状態), ['調べた候補']);
  assert.equal(P.節.仮に決めた点.length, 2);
  assert.equal(P.節.見出しの分け方.length, 5);
  assert.deepEqual(Object.keys(P.節.読んだ範囲).sort(), ['ファイル', '候補']);
  assert.deepEqual(P.節.テストベースへの指摘.map((x) => [x.key, x.same]), [['新-1001', 0]]);
  assert.equal(P.節.足りない箇所[0].指摘, '新-1001');
});

test('--prev に前の回のテストケースの JSON を渡すと、同じファイル、行、問題の指摘は、前の回と同じ番号を持つ(same)', () => {
  const src = put('シナリオ-結合.json', scenarioJson('結合'));
  const prevJ = withCases('結合');
  prevJ.節.テストベースへの指摘[0].番号 = 7;
  const prev = put('prev.json', prevJ);
  const part = path.join(tmp, 'p2', 'part.json');
  const r = run(src, part, '--chosen', 'すべての候補', '--prev', prev);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(part, 'utf8')).節.テストベースへの指摘.map((x) => x.same), [7]);
});

test('2 回目の流し直しでも、部分とテストケースの部分を write-test-cases-json.js が束ね、指摘の番号が変わらず、残った指摘になる', () => {
  const src = put('流し直し/シナリオ-結合.json', scenarioJson('結合'));
  const first = path.join(tmp, '流し直し', 'テストケース-結合.json');
  const part1 = path.join(tmp, 'q', 'part1.json');
  assert.equal(run(src, part1, '--chosen', 'すべての候補').status, 0);
  const cases = put('q/cases.json', casesPart(withCases('結合')));
  assert.equal(spawnSync(process.execPath, [writer, first, part1, cases], { encoding: 'utf8' }).status, 0);
  const part2 = path.join(tmp, 'q', 'part2.json');
  assert.equal(run(src, part2, '--chosen', 'すべての候補', '--prev', first).status, 0);
  const again = path.join(tmp, '流し直し', 'テストケース-結合-2.json');
  const r = spawnSync(process.execPath, [writer, again, part2, cases, '--prev', first], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const J = JSON.parse(fs.readFileSync(again, 'utf8'));
  assert.deepEqual(J.節.テストベースへの指摘.map((x) => x.番号), [1]);
  assert.deepEqual(J.節.今回の状態.残った指摘, ['指摘-1']);
  assert.equal(J.節.今回の状態.回, '2 回目以降');
});

test('形が外れたシナリオの JSON と、引数の誤りは、部分を書かずに「理由:」と「ユーザーが次にすること:」の行を出して止まる', () => {
  const bad = scenarioJson('結合');
  delete bad.シナリオ[0].ID;
  const out = path.join(tmp, 'x.json');
  const r = run(put('bad-scn.json', bad), out, '--chosen', 'すべての候補');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: /m);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(fs.existsSync(out), false);
  const sample = path.join(__dirname, '見本の JSON', 'テストケース-単体.json');
  assert.equal(run(sample, out, '--chosen', 'すべての候補').status, 1);
  assert.equal(run().status, 2);
  assert.equal(run('a.json', 'b.json', '--prev').status, 2);
});

test('調べた候補の選び方は、引数 --chosen の値を書き、シナリオの JSON から写さない。--chosen がないと引数の誤りで止まる', () => {
  const S = scenarioJson('結合');
  assert.equal(S.節.今回の状態.調べた候補, 'すべての候補');
  const src = put('chosen/シナリオ-結合.json', S);
  const out = path.join(tmp, 'chosen', 'part.json');
  assert.equal(run(src, out, '--chosen', '前の回の選択を引き継いだ').status, 0);
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).節.今回の状態.調べた候補, '前の回の選択を引き継いだ');
  const none = path.join(tmp, 'chosen', 'none.json');
  assert.equal(run(src, none).status, 2);
  assert.equal(run(src, none, '--chosen', '決まりにない値').status, 2);
  assert.equal(fs.existsSync(none), false);
});
