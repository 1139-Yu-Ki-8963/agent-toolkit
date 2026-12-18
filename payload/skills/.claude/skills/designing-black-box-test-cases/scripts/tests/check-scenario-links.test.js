#!/usr/bin/env node
// 目的: check-scenario-links.js が、結合と総合の JSON で、すべてのテストケースが JSON の中のシナリオの ID を持ち、すべてのシナリオがテストケースを持つかを確かめ、単体の JSON を通すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-scenario-links.js、./scenario-fixtures.js、../../samples/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { check } = require('../check-scenario-links.js');
const { scenarioOnly, withCases } = require('./scenario-fixtures.js');

const script = path.join(__dirname, '..', 'check-scenario-links.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'scn-links-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const clone = (o) => JSON.parse(JSON.stringify(o));

for (const stage of ['結合', '総合']) {
  test(`${stage}: すべてのテストケースがシナリオの ID を持つ JSON は、外れが 0 件`, () => {
    assert.deepEqual(check(withCases(stage)), []);
  });
  test(`${stage}: テストケースが 0 件でシナリオだけの JSON は、外れが 0 件`, () => {
    assert.deepEqual(check(scenarioOnly(stage)), []);
  });
}

test('テストケースの欄「シナリオ」がないと、そのテストケースの ID を挙げて外れにする', () => {
  const J = withCases('結合');
  delete J.テストケース[2].シナリオ;
  const e = check(J);
  assert.equal(e.length, 1);
  assert.match(e[0], /TC-003/);
});

test('テストケースの欄「シナリオ」が JSON にないシナリオの ID を指すと、外れにする', () => {
  const J = withCases('結合');
  J.テストケース[0].シナリオ = 'SC-099';
  const e = check(J);
  assert.ok(e.some((x) => /TC-001/.test(x) && /SC-099/.test(x)), e.join('\n'));
});

test('テストケースを 1 件も持たないシナリオが、テストケースのある JSON にあると、外れにする', () => {
  const J = withCases('結合');
  J.テストケース = J.テストケース.filter((c) => c.シナリオ !== 'SC-003');
  const e = check(J);
  assert.ok(e.some((x) => /SC-003/.test(x)), e.join('\n'));
});

test('結合の JSON がシナリオを持たないと、外れにする', () => {
  const J = clone(withCases('結合'));
  delete J.シナリオ;
  assert.ok(check(J).some((x) => /シナリオを 1 件以上持つ/.test(x)));
});

test('単体の JSON(見本)は、確かめずに通し、単体の JSON がシナリオを持つと外れにする', () => {
  const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'samples', 'テストケース-単体.json'), 'utf8'));
  assert.deepEqual(check(sample), []);
  sample.テストケース[0].シナリオ = 'SC-001';
  assert.equal(check(sample).length, 1);
});

test('コマンド: 合格は終了コード 0、外れは 1、引数の誤りは 2 で、外れと引数の誤りは「理由:」と「ユーザーが次にすること:」の行を標準エラーに出す', () => {
  const good = path.join(tmp, 'good.json');
  fs.writeFileSync(good, JSON.stringify(withCases('結合')));
  const badJ = withCases('結合');
  delete badJ.テストケース[0].シナリオ;
  const bad = path.join(tmp, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify(badJ));
  const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
  assert.equal(run(good).status, 0);
  assert.match(run(good).stdout, /^問題なし: /);
  for (const r of [run(bad), run(), run(path.join(tmp, 'ない.json'))]) {
    assert.ok(r.status === 1 || r.status === 2);
    assert.match(r.stderr, /^理由: /m);
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
  }
  assert.equal(run(bad).status, 1);
  assert.equal(run().status, 2);
});
