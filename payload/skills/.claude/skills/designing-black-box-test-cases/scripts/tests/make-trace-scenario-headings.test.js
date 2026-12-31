#!/usr/bin/env node
// 目的: 同じ名前の見出しを 2 つ持つ架空の返品の資料で、scenario-headings.mjs、take-scenario-parts.js、make-trace.mjs の出力が、write-test-cases-json.js と 決まり/工程の範囲.sql を通ることと、make-trace.mjs が、シナリオの出典に入らない参照の見出しの行の「候補の外」を通すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../ の各スクリプト、./scenario-fixtures.js、./pipeline-helpers.js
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
const boundary = require('./工程の範囲の呼び方.js');
const { checkBoundary } = boundary;

const script = (name) => path.join(__dirname, '..', name);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ret-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// scenario-headings は、書き出しの決まりの引数にする
const command = (name, args) => (name === 'take-scenario-parts.js' ? require('./呼び方.mjs').argv(path.join(__dirname, '..'), name, args) : name === 'scenario-headings.mjs' ? [script('../../共通/scripts/shared/書き出す.mjs'), '決まり/見出しの分け方.sql', `元=${args[0]}`, `出力:=${args[1]}`] : [script(name), ...args]);
const run = (name, args, cwd = tmp) => spawnSync(process.execPath, command(name, args), { encoding: 'utf8', cwd });
const put = (rel, text) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof text === 'string' ? text : JSON.stringify(text)); return p; };
const load = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

// 「承認」の見出しが 2 つある返品の資料
const FILE = 'docs/返品の業務フロー.md';
const DOC = ['# 返品の業務フロー', '', '## 承認', '', '上長が返品を承認する。', '', '## 出荷', '', '返品の品を出荷する。', '', '## 承認', '', '夜間の処理で、返品の番号を請求の仕組みへ渡す。', '', '```', '# 見出しでない行', '```', ''].join('\n');
const head = (name, range, kind) => ({ ファイル: FILE, 見出し: name, 行の範囲: range, 分け方: kind, 決め手になった文: kind === '範囲' ? '流れを書いている' : '題名だけの見出し', 指摘: '' });
const HEADS = [head('返品の業務フロー', '1-1', '参照'), head('承認', '3-5', '範囲'), head('出荷', '7-9', '範囲'), head('承認', '11-17', '参照')];
put(FILE, DOC);

const returnScenario = () => {
  const o = scenarioJson('結合');
  o.業務の資料 = [FILE];
  o.節.読んだ範囲.ファイル = [{ テストベースのファイル: FILE, 行の数: 17, 読んだ行の範囲: '1-17' }];
  o.節.読んだ範囲.見出しの分け方 = HEADS.map((h) => ({ ...h }));
  // シナリオの JSON の指摘が指すファイルを置く(引用を、ファイルの行から作るため)
  for (const r of o.節.業務の資料への指摘) put(r.ファイル, Array.from({ length: 60 }, (_, i) => (i + 1 === r.行 ? r.引用 : (i + 1) + ' 行目の文')).join('\n') + '\n');
  for (const s of o.シナリオ) { s.出典 = [{ ファイル: FILE, 見出し: '承認', 行の範囲: '5' }]; for (const n of s.流れ) n.出典 = { ファイル: FILE, 見出し: '承認', 行の範囲: '5' }; }
  return o;
};
const rule = (line, tcs) => ({ ファイル: FILE, 行: line, 扱い: '決まりを挙げた', 決まり: { 番号: '決-1', 文: '上長が返品を承認する' }, 挙げた人: '2 人', テストケース: tcs, 期待結果の導き方か理由: '「承認する」→ 承認済みになる' });

test('scenario-headings.mjs は、同じ名前の見出しが 2 つあっても、行の範囲をずらさずに step 3-1 の結果を書く', () => {
  const src = put('a/シナリオ-結合.json', returnScenario());
  const out = path.join(tmp, 'a', '3-1.json');
  const r = run('scenario-headings.mjs', [src, out]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(load(out).見出しの分け方.map((x) => [x.見出し, x.本文の行の範囲]), HEADS.map((h) => [h.見出し, h.行の範囲]));
  const shape = run('../../共通/scripts/shared/確かめる.mjs', ['形', path.join(__dirname, '..', '..', 'references', '途中の結果.schema.json'), out]);
  if (!/Ajv/.test(shape.stderr)) assert.equal(shape.status, 0, shape.stderr + shape.stdout);
  const old = returnScenario();
  delete old.節.読んだ範囲.見出しの分け方[0].行の範囲;
  const bad = run('scenario-headings.mjs', [put('a/old.json', old), out]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /作り直して/);
});

test('take-scenario-parts.js は、行の範囲を写さず、行の範囲を持たない古いシナリオの JSON では止まって作り直しを案内する', () => {
  const part = path.join(tmp, 'b', 'part.json');
  const r = run('take-scenario-parts.js', [put('b/シナリオ-結合.json', returnScenario()), part, '--chosen', 'すべての候補']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(load(part).節.見出しの分け方.length, 4);
  assert.ok(load(part).節.見出しの分け方.every((x) => !('行の範囲' in x)));
  const old = returnScenario();
  old.節.読んだ範囲.見出しの分け方.forEach((x) => { delete x.行の範囲; });
  const out = path.join(tmp, 'b', 'old-part.json');
  const bad = run('take-scenario-parts.js', [put('b/old.json', old), out, '--chosen', 'すべての候補']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /行の範囲がない/);
  assert.match(bad.stderr, /作り直して/);
  assert.equal(fs.existsSync(out), false);
});

test('make-trace.mjs は、決まりの行だけから全行の表を書き、シナリオの JSON からテストケース側の工程の確かめまで通る。1 行にまとめた見出しの一覧では、同じ確かめが外れる', async () => {
  const dir = 'c';
  const src = put(dir + '/シナリオ-結合.json', returnScenario());
  const rules = put(dir + '/rules.json', { 行: [rule(5, ['TC-001']), { ファイル: FILE, 行: 9, 扱い: '候補の外', 決まり: null, 挙げた人: '', テストケース: [], 期待結果の導き方か理由: 'どの候補の出典にも入らない' }] });
  const tracePart = path.join(tmp, dir, 'trace.json');
  const r = run('make-trace.mjs', [src, rules, tracePart]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /候補の外: 出荷: docs\/返品の業務フロー\.md:9\n/);
  const trace = load(tracePart).節.トレーサビリティ;
  const covered = trace.flatMap((x) => Array.from({ length: x.終了行 - x.開始行 + 1 }, (_, i) => x.開始行 + i));
  assert.deepEqual(covered, Array.from({ length: 17 }, (_, i) => i + 1));
  assert.deepEqual(trace.filter((x) => x.扱い === '見出し').map((x) => x.開始行), [1, 3, 7, 11]);
  assert.equal(trace.find((x) => x.開始行 === 5).原文, '上長が返品を承認する。');

  const part1 = path.join(tmp, dir, 'part1.json');
  assert.equal(run('take-scenario-parts.js', [src, part1, '--chosen', 'すべての候補']).status, 0);
  const J = withCases('結合');
  J.テストベース = [FILE];
  const cases = casesPart(J);
  cases.節.トレーサビリティ = [];
  cases.節.網羅 = cases.節.網羅.filter((x) => x.網羅 === '○').concat([{ 確かめるべきもの: '工程の単位: 出荷', 種類: '工程の単位', テストケース: [], 網羅: '×', 確かめていない理由: 'どの候補の流れにも入らなかった(' + FILE + ':9)' }]);
  const out = path.join(tmp, dir, 'テストケース-結合.json');
  const w = run('write-test-cases-json.js', [out, part1, put(dir + '/cases.json', cases), tracePart]);
  assert.equal(w.status, 0, w.stderr);
  const checked = boundary.run(['対象=' + out], { cwd: tmp });
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);

  const merged = load(out);
  merged.節.見出しの分け方.splice(3, 1);
  const { problems } = await checkBoundary(merged, '結合', { baseDirs: [tmp] });
  assert.ok(problems.some((p) => p.includes('数が合わない')), problems.join('\n'));
});

test('make-trace.mjs は、見出しの行や空の行を決まりにすると外れ、扱いの取り違えも外れて、何も書かない', () => {
  const src = put('d/シナリオ-結合.json', returnScenario());
  const out = path.join(tmp, 'd', 'trace.json');
  const cases = [
    [rule(3, []), /見出しの行に、決まりの行がある/],
    [rule(4, []), /空の行の行に、決まりの行がある/],
    [{ ...rule(5, []), 扱い: '参照の見出しの決まり(候補の外)' }, /参照の見出しでない行/],
        [{ ...rule(5, []), 扱い: '決まりを含まない' }, /AI が書く扱いでない/],
    [rule(99, []), /行の番号でない/],
  ];
  for (const [row, message] of cases) {
    const r = run('make-trace.mjs', [src, put('d/rules.json', { 行: [row] }), out]);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, message);
    assert.equal(fs.existsSync(out), false);
  }
});

test('make-trace.mjs は、一覧にない見出し(絞り込みで落ちた見出し)の行も覆い、工程の確かめの見出しの数が合う', async () => {
  const s = returnScenario();
  s.節.読んだ範囲.見出しの分け方 = [{ ...HEADS[1] }];
  const out = path.join(tmp, 'e', 'trace.json');
  const r = run('make-trace.mjs', [put('e/シナリオ-結合.json', s), put('e/rules.json', { 行: [] }), out]);
  assert.equal(r.status, 0, r.stderr);
  const J = withCases('結合');
  J.テストベース = [FILE];
  J.節.トレーサビリティ = load(out).節.トレーサビリティ;
  J.節.見出しの分け方 = [{ ...HEADS[1] }];
  delete J.節.見出しの分け方[0].行の範囲;
  const { problems } = await checkBoundary(J, '結合', { baseDirs: [tmp] });
  assert.deepEqual(problems.filter((p) => p.includes('見出し')), []);
});

test('make-trace.mjs は、指されている参照の見出しでも、どのシナリオの出典にも入らない行は「候補の外」を通し、出典に入る行は外れにする', () => {
  const s = returnScenario();
  const outside = { ...rule(13, []), 扱い: '候補の外', 決まり: null, 挙げた人: '' };
  const ok = path.join(tmp, 'g', 'trace.json');
  const r = run('make-trace.mjs', [put('g/シナリオ-結合.json', s), put('g/rules.json', { 行: [outside] }), ok]);
  assert.equal(r.status, 0, r.stderr);
  // 後ろの step の確かめ(束ねて書く確かめと、工程の範囲の確かめ)も通る
  const part1 = path.join(tmp, 'g', 'part1.json');
  assert.equal(run('take-scenario-parts.js', [path.join(tmp, 'g', 'シナリオ-結合.json'), part1, '--chosen', 'すべての候補']).status, 0);
  const J = withCases('結合');
  J.テストベース = [FILE];
  const cases = casesPart(J);
  cases.節.トレーサビリティ = [];
  cases.節.網羅 = cases.節.網羅.filter((x) => x.網羅 === '○').concat([{ 確かめるべきもの: '工程の単位: 出荷', 種類: '工程の単位', テストケース: [], 網羅: '×', 確かめていない理由: 'どの候補の流れにも入らなかった(' + FILE + ':9)' }, { 確かめるべきもの: '工程の単位: 承認', 種類: '工程の単位', テストケース: [], 網羅: '×', 確かめていない理由: 'どの候補の流れにも入らなかった(' + FILE + ':5)' }]);
  const merged = path.join(tmp, 'g', 'テストケース-結合.json');
  const w = run('write-test-cases-json.js', [merged, part1, put('g/cases.json', cases), ok]);
  assert.equal(w.status, 0, w.stderr);
  const checked = boundary.run(['対象=' + merged], { cwd: tmp });
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  for (const c of s.シナリオ) c.出典.push({ ファイル: FILE, 見出し: '承認', 行の範囲: '13' });
  const out = path.join(tmp, 'h', 'trace.json');
  const bad = run('make-trace.mjs', [put('h/シナリオ-結合.json', s), put('h/rules.json', { 行: [outside] }), out]);
  assert.equal(bad.status, 1, bad.stdout);
  assert.match(bad.stderr, /参照の見出しの決まり/);
  assert.equal(fs.existsSync(out), false);
});

test('make-trace.mjs は、外側の見出しだけを持つ置き場の下の小見出しの行を、置き場の中として扱う。置き場の外の見出しの下は扱わない', async () => {
  const file = 'docs/返品の受付.md';
  put(file, ['# 返品の受付', '', '## 手順', '', '### 確認', '', '上長が返品を確認する。', '', '## 記録', '', '返品を記録する。', ''].join('\n'));
  const s = returnScenario();
  s.業務の資料 = [file];
  s.節.読んだ範囲.見出しの分け方 = [{ ファイル: file, 見出し: '手順', 行の範囲: '3-8', 分け方: '範囲', 決め手になった文: '入力の定義の置き場', 指摘: '' }];
  const src = put('i/シナリオ-結合.json', s);
  const row = (line) => ({ ファイル: file, 行: line, 扱い: '候補の外', 決まり: null, 挙げた人: '', テストケース: [], 期待結果の導き方か理由: 'どの候補の出典にも入らない' });
  const out = path.join(tmp, 'i', 'trace.json');
  const r = run('make-trace.mjs', [src, put('i/rules.json', { 行: [row(7)] }), out]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /候補の外: 手順: docs\/返品の受付\.md:7\n/);
  const J = withCases('結合');
  J.テストベース = [file];
  J.節.トレーサビリティ = load(out).節.トレーサビリティ;
  J.節.見出しの分け方 = s.節.読んだ範囲.見出しの分け方.map(({ 行の範囲, ...rest }) => rest);
  J.節.網羅 = J.節.網羅.concat([{ 確かめるべきもの: '工程の単位: 手順', 種類: '工程の単位', テストケース: [], 網羅: '×', 確かめていない理由: 'どの候補の流れにも入らなかった(' + file + ':7)' }]);
  const { problems } = await checkBoundary(J, '結合', { baseDirs: [tmp] });
  assert.deepEqual(problems.filter((p) => p.includes('見出し') || p.includes('候補の外')), []);
  const bad = run('make-trace.mjs', [src, put('i/rules2.json', { 行: [row(11)] }), path.join(tmp, 'i', 'no.json')]);
  assert.equal(bad.status, 1, bad.stdout);
  assert.match(bad.stderr, /見出しの一覧にない見出しの下の行/);
});

test('take-scenario-parts.js は、定義の順に並んだ見出しの分け方を、ファイルの中の行の順にそろえる', () => {
  const s = returnScenario();
  s.節.読んだ範囲.見出しの分け方 = [HEADS[2], HEADS[0], HEADS[3], HEADS[1]].map((h) => ({ ...h }));
  const out = path.join(tmp, 'j', 'part.json');
  const r = run('take-scenario-parts.js', [put('j/シナリオ-結合.json', s), out, '--chosen', 'すべての候補']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(load(out).節.見出しの分け方.map((x) => x.見出し), HEADS.map((h) => h.見出し));
});
