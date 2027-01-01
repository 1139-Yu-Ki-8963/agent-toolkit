#!/usr/bin/env node
// 目的: check-scenario-links.js が、結合と総合のテストケースの JSON で、すべてのテストケースが、トップの欄 シナリオのファイル が指すシナリオの JSON の中のシナリオの ID を持ち、すべてのシナリオがテストケースを持つかを確かめ、単体の JSON を通すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-scenario-links.js、./scenario-fixtures.js、見本の JSON/テストケース-単体.json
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
const { argv, check } = require('./呼び方.mjs');
const { scenarioJson, withCases } = require('./scenario-fixtures.js');

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'scn-links-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

for (const stage of ['結合', '総合']) {
  test(`${stage}: すべてのテストケースがシナリオの JSON の ID を持ち、すべてのシナリオがテストケースを持つと、外れが 0 件`, () => {
    assert.deepEqual(check(withCases(stage), scenarioJson(stage)), []);
  });
}

test('テストケースの欄「シナリオ」がないと、そのテストケースの ID を挙げて外れにする', () => {
  const J = withCases('結合');
  delete J.テストケース[2].シナリオ;
  const e = check(J, scenarioJson('結合'));
  assert.ok(e.some((x) => /TC-003/.test(x)), e.join('\n'));
});

test('テストケースの欄「シナリオ」が、シナリオの JSON にない ID を指すと、外れにする', () => {
  const J = withCases('結合');
  J.テストケース[0].シナリオ = 'SC-099';
  const e = check(J, scenarioJson('結合'));
  assert.ok(e.some((x) => /TC-001/.test(x) && /SC-099/.test(x)), e.join('\n'));
});

test('テストケースの欄「業務」がないか、そのシナリオの業務と違うと、そのテストケースの ID を挙げて外れにする。単体が業務を持つと外れにする', () => {
  const J = withCases('結合');
  delete J.テストケース[0].業務;
  J.テストケース[3].業務 = '返品';
  const e = check(J, scenarioJson('結合'));
  assert.ok(e.some((x) => /TC-001\.業務: 欄がない/.test(x)), e.join('\n'));
  assert.ok(e.some((x) => /TC-004\.業務/.test(x) && /返品/.test(x) && /出荷/.test(x)), e.join('\n'));
  assert.equal(e.length, 2, e.join('\n'));
  const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '見本の JSON', 'テストケース-単体.json'), 'utf8'));
  sample.テストケース[0].業務 = '受注';
  assert.equal(check(sample, null).length, 1);
});

test('テストケースを 1 件も持たないシナリオがあると、外れにする', () => {
  const J = withCases('結合');
  J.テストケース = J.テストケース.filter((c) => c.シナリオ !== 'SC-003');
  const e = check(J, scenarioJson('結合'));
  assert.ok(e.some((x) => /SC-003/.test(x)), e.join('\n'));
});

test('結合の JSON が、シナリオのファイルの欄を持たないか、シナリオの JSON が読めないか、工程が違うと、外れにする', () => {
  const J = withCases('結合');
  delete J.シナリオのファイル;
  assert.ok(check(J, scenarioJson('結合')).some((x) => /シナリオのファイル/.test(x)));
  assert.ok(check(withCases('結合'), null).some((x) => /シナリオを 1 件以上持つ JSON として読めない/.test(x)));
  assert.ok(check(withCases('結合'), scenarioJson('総合')).some((x) => /工程が「総合」/.test(x)));
});

test('単体の JSON(見本)は通し、単体の JSON がシナリオのファイルかテストケースのシナリオを持つと外れにする', () => {
  const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '見本の JSON', 'テストケース-単体.json'), 'utf8'));
  assert.deepEqual(check(sample, null), []);
  sample.テストケース[0].シナリオ = 'SC-001';
  assert.equal(check(sample, null).length, 1);
  sample.シナリオのファイル = 'シナリオ-結合.json';
  assert.equal(check(sample, null).length, 2);
});

test('コマンド: 合格は終了コード 0、外れは 1、引数の誤りは 2 で、外れと引数の誤りは「理由:」と「ユーザーが次にすること:」の行を標準エラーに出す。シナリオの JSON は、テストケースの JSON と同じフォルダから読む', () => {
  const put = (name, o) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(o)); return p; };
  put('シナリオ-結合.json', scenarioJson('結合'));
  const good = put('good.json', withCases('結合'));
  const badJ = withCases('結合');
  delete badJ.テストケース[0].シナリオ;
  const bad = put('bad.json', badJ);
  const noScn = put('no-scn.json', Object.assign(withCases('結合'), { シナリオのファイル: 'ない.json' }));
  const run = (...a) => spawnSync(process.execPath, argv(path.join(__dirname, '..'), 'check-scenario-links.js', a), { encoding: 'utf8' });
  assert.equal(run(good).status, 0, run(good).stderr);
  assert.match(run(good).stdout, /^問題なし: /);
  for (const r of [run(bad), run(noScn), run(), run(path.join(tmp, 'ない.json'))]) {
    assert.ok(r.status === 1 || r.status === 2);
    assert.match(r.stderr, /^理由: /m);
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
  }
  assert.equal(run(bad).status, 1);
  assert.equal(run(noScn).status, 1);
  assert.equal(run().status, 2);
});

test('--only に渡した ID のシナリオだけを確かめる。並びが空か、無い ID があると外れる', () => {
  const S = scenarioJson('総合');
  S.シナリオ = S.シナリオ.slice(0, 2);
  // 外した 3 件のシナリオを指す欄を、シナリオの JSON の形に合わせて除く
  const kept = new Set(S.シナリオ.map((x) => x.ID));
  for (const key of Object.keys(S.節.今回の状態)) if (/シナリオ$/.test(key)) S.節.今回の状態[key] = S.節.今回の状態[key].filter((x) => kept.has(x.ID || x));
  for (const row of S.節.網羅) row.シナリオ = row.シナリオ.filter((x) => kept.has(x));
  S.節.網羅 = S.節.網羅.filter((row) => row.網羅 !== '○' || row.シナリオ.length > 0);
  S.数えた流れ = S.数えた流れ.filter((f) => kept.has(f.シナリオ));
  const J = withCases('総合');
  const id = S.シナリオ[0].ID;
  J.テストケース = J.テストケース.filter((c) => c.シナリオ === id);
  fs.writeFileSync(path.join(tmp, J.シナリオのファイル), JSON.stringify(S));
  const file = path.join(tmp, 'テストケース-only.json');
  fs.writeFileSync(file, JSON.stringify(J));
  const run = (...a) => spawnSync(process.execPath, argv(path.join(__dirname, '..'), 'check-scenario-links.js', [file, ...a]), { encoding: 'utf8' });
  const ok = run('--only', id);
  assert.equal(ok.status, 0, ok.stderr);
  const all = run();
  assert.equal(all.status, 1);
  assert.match(all.stderr, /属するテストケースが 0 件/);
  assert.match(run('--only', '').stderr, /並びが空/);
  assert.match(run('--only', id + ',SC-099').stderr, /にない ID: SC-099/);
});
