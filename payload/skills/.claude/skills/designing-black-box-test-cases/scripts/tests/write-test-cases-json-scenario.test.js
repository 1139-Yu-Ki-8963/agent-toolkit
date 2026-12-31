#!/usr/bin/env node
// 目的: write-test-cases-json.js が、take-scenario-parts.js が書いた部分と、テストケースの部分を束ねて、シナリオの配列を持たず、トップの欄 シナリオのファイル と、テストケースごとの欄 シナリオ を持つ結合か総合のテストケースの JSON を書くことと、シナリオの JSON にない ID を持つテストケースの JSON を、check-scenario-links.js が外れにすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../write-test-cases-json.js、../take-scenario-parts.js、../check-scenario-links.js、./scenario-fixtures.js、./pipeline-helpers.js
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
const { validate } = require('./テストケースの確かめ.js');

const take = path.join(__dirname, '..', 'take-scenario-parts.js');
const writer = path.join(__dirname, '..', 'write-test-cases-json.js');
const links = path.join(__dirname, '..', 'check-scenario-links.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-scn-'));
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
const put = (p, o) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(o));
  if (o && o['節'] && Array.isArray(o['節']['業務の資料への指摘'])) writeDocs(path.dirname(p), o['節']['業務の資料への指摘']);
  return p;
};
const { argv } = require('./呼び方.mjs');
const node = (s, ...a) => spawnSync(process.execPath, argv(path.join(__dirname, '..'), path.basename(s), a), { encoding: 'utf8' });

for (const stage of ['結合', '総合']) {
  test(`${stage}: シナリオの JSON から作った部分と、テストケースの部分を束ねると、シナリオの配列を持たず、すべてのテストケースがシナリオの JSON の ID を持つ JSON を書く`, () => {
    const dir = path.join(tmp, stage);
    const scn = put(path.join(dir, `シナリオ-${stage}.json`), scenarioJson(stage));
    const part1 = path.join(dir, 'part1.json');
    assert.equal(node(take, scn, part1, '--chosen', 'すべての候補').status, 0);
    const out = path.join(dir, `テストケース-${stage}.json`);
    const r = node(writer, out, part1, put(path.join(dir, 'cases.json'), casesPart(withCases(stage))));
    assert.equal(r.status, 0, r.stderr);
    const J = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual(validate(J), []);
    assert.equal('シナリオ' in J, false, 'トップに シナリオ の配列がある');
    assert.equal(J.シナリオのファイル, `シナリオ-${stage}.json`);
    assert.equal(J.テストケース.length, stage === '総合' ? 5 : 12);
    const ids = new Set(scenarioJson(stage).シナリオ.map((x) => x.ID));
    assert.ok(J.テストケース.every((tc) => ids.has(tc.シナリオ)), 'シナリオの JSON にない ID を持つテストケースがある');
    assert.equal(JSON.stringify(J.節).includes('"シナリオ"'), false, '節に 欄 シナリオ がある');
    assert.equal(JSON.stringify(J.節.今回の状態).includes('SC'), false);
    assert.equal(node(links, out).status, 0);
    assert.deepEqual(J.節.テストベースへの指摘.map((x) => x.番号), [1]);
    assert.equal(J.節.足りない箇所[0].指摘, '指摘-1');
    assert.match(J.節.網羅.find((x) => x.網羅 === '×').確かめていない理由, /指摘-1/);
  });
}

test('部分が業務を書かなくても、スクリプトが、シナリオの JSON のシナリオの業務を、すべてのテストケースに写す。違う業務を書いた部分は外れにする', () => {
  const dir = path.join(tmp, 'biz');
  const scn = put(path.join(dir, 'シナリオ-結合.json'), scenarioJson('結合'));
  const part1 = path.join(dir, 'part1.json');
  assert.equal(node(take, scn, part1, '--chosen', 'すべての候補').status, 0);
  const full = withCases('結合');
  for (const c of full.テストケース) delete c.業務;
  const out = path.join(dir, 'テストケース-結合.json');
  const r = node(writer, out, part1, put(path.join(dir, 'cases.json'), casesPart(full)));
  assert.equal(r.status, 0, r.stderr);
  const J = JSON.parse(fs.readFileSync(out, 'utf8'));
  const bizOf = Object.fromEntries(scenarioJson('結合').シナリオ.map((s) => [s.ID, s.業務]));
  assert.ok(J.テストケース.every((tc) => tc.業務 === bizOf[tc.シナリオ]));
  assert.equal(new Set(J.テストケース.map((tc) => tc.業務)).size, 2);
  assert.equal(node(links, out).status, 0);
  const wrong = withCases('結合');
  wrong.テストケース[0].業務 = '返品';
  const out2 = path.join(dir, 'テストケース-結合-2.json');
  const w = node(writer, out2, part1, put(path.join(dir, 'cases2.json'), casesPart(wrong)));
  assert.equal(w.status, 1);
  assert.match(w.stderr, /TC-001\.業務/);
  assert.equal(fs.existsSync(out2), false);
});

test('シナリオの JSON にない ID を持つテストケースがあると、check-scenario-links.js が外れにする', () => {
  const dir = path.join(tmp, 'bad');
  const scn = put(path.join(dir, 'シナリオ-結合.json'), scenarioJson('結合'));
  const part1 = path.join(dir, 'part1.json');
  assert.equal(node(take, scn, part1, '--chosen', 'すべての候補').status, 0);
  const full = withCases('結合');
  full.テストケース[0].シナリオ = 'SC-099';
  const out = path.join(dir, 'テストケース-結合.json');
  const w = node(writer, out, part1, put(path.join(dir, 'cases.json'), casesPart(full)));
  assert.equal(w.status, 0, w.stderr);
  const r = node(links, out);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /SC-099/);
});

test('部分がシナリオの配列を持つと、write-test-cases-json.js は、決まった欄の外の欄として止まる', () => {
  const dir = path.join(tmp, 'old-shape');
  const out = path.join(dir, 'テストケース-結合.json');
  const r = node(writer, out, put(path.join(dir, 'p.json'), { シナリオ: scenarioJson('結合').シナリオ }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /決まった欄の外の欄: シナリオ/);
  assert.equal(fs.existsSync(out), false);
});
