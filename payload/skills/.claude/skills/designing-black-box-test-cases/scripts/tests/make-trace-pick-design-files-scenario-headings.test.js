#!/usr/bin/env node
// 目的: 同じ名前の見出しを 2 つ持つ架空の返品の資料で、scenario-headings.mjs、take-scenario-parts.js、make-trace.mjs の出力が、write-test-cases-json.js と check-stage-boundary.js を通ることと、pick-design-files.mjs が読むファイルを選ぶことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../ の各スクリプト、./scenario-fixtures.js、./pipeline-helpers.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { scenarioJson, withCases } = require('./scenario-fixtures.js');
const { casesPart } = require('./pipeline-helpers.js');
const { checkBoundary } = require('../check-stage-boundary.js');

const script = (name) => path.join(__dirname, '..', name);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ret-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, args, cwd = tmp) => spawnSync(process.execPath, [script(name), ...args], { encoding: 'utf8', cwd });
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
  const shape = run('check-shape.mjs', [path.join(__dirname, '..', '..', 'references', '途中の結果.schema.json'), out]);
  if (!/Ajv/.test(shape.stderr)) assert.equal(shape.status, 0, shape.stderr + shape.stdout);
  const old = returnScenario();
  delete old.節.読んだ範囲.見出しの分け方[0].行の範囲;
  const bad = run('scenario-headings.mjs', [put('a/old.json', old), out]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /作り直して/);
});

test('take-scenario-parts.js は、行の範囲を写さず、行の範囲を持たない古いシナリオの JSON では止まって作り直しを案内する', () => {
  const part = path.join(tmp, 'b', 'part.json');
  const r = run('take-scenario-parts.js', [put('b/シナリオ-結合.json', returnScenario()), part]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(load(part).節.見出しの分け方.length, 4);
  assert.ok(load(part).節.見出しの分け方.every((x) => !('行の範囲' in x)));
  const old = returnScenario();
  old.節.読んだ範囲.見出しの分け方.forEach((x) => { delete x.行の範囲; });
  const out = path.join(tmp, 'b', 'old-part.json');
  const bad = run('take-scenario-parts.js', [put('b/old.json', old), out]);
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
  assert.equal(run('take-scenario-parts.js', [src, part1]).status, 0);
  const J = withCases('結合');
  J.テストベース = [FILE];
  const cases = casesPart(J);
  cases.節.トレーサビリティ = [];
  cases.節.網羅 = cases.節.網羅.filter((x) => x.網羅 === '○').concat([{ 確かめるべきもの: '工程の単位: 出荷', 種類: '工程の単位', テストケース: [], 網羅: '×', 確かめていない理由: 'どの候補の流れにも入らなかった(' + FILE + ':9)' }]);
  const out = path.join(tmp, dir, 'テストケース-結合.json');
  const w = run('write-test-cases-json.js', [out, part1, put(dir + '/cases.json', cases), tracePart]);
  assert.equal(w.status, 0, w.stderr);
  const checked = run('check-stage-boundary.js', [out]);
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
    [{ ...rule(13, []), 扱い: '候補の外' }, /参照の見出しの決まり/],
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

test('pick-design-files.mjs は、シナリオが根拠にしたファイルだけを選び、根拠が 1 件も無いときは業務か段の名前をパスに持つファイルを選ぶ', () => {
  for (const f of ['設計/返品の承認.md', '設計/受注登録の画面.md', '設計/在庫.md', 'extra/権限.md']) put('f/' + f, '# x\n');
  const cwd = path.join(tmp, 'f');
  const s = returnScenario();
  s.シナリオ[0].出典 = [{ ファイル: '設計/在庫.md', 見出し: 'x', 行の範囲: '1' }];
  const pick = (json, ...paths) => { const r = run('pick-design-files.mjs', [put('f/s.json', json), ...paths], cwd); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const bySource = pick(s, '設計', 'extra/権限.md');
  assert.equal(bySource.選び方, '根拠');
  assert.deepEqual(bySource.読むファイル, ['extra/権限.md', path.join('設計', '在庫.md')]);
  assert.equal(bySource.読まないファイル.length, 2);
  const byName = pick(returnScenario(), '設計');
  assert.equal(byName.選び方, '名前');
  assert.deepEqual(byName.読むファイル, [path.join('設計', '受注登録の画面.md')]);
  assert.equal(run('pick-design-files.mjs', [path.join(cwd, 's.json')], cwd).status, 2);
});
