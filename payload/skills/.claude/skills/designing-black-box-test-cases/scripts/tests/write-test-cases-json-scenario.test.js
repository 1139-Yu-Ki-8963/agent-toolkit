#!/usr/bin/env node
// 目的: write-test-cases-json.js が、シナリオを持つ部分の JSON と、シナリオの欄を持つテストケースの部分の JSON を束ねて、シナリオ入りのテストケースの JSON を書き、節「網羅」の行へ属するテストケースの ID を足し、シナリオにない ID を持つテストケースの JSON を書かないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../write-test-cases-json.js、../check-scenario-links.js、./scenario-fixtures.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { scenarioOnly, withCases } = require('./scenario-fixtures.js');
const { validate } = require('../check-test-cases-json.js');
const { check } = require('../check-scenario-links.js');
const { toPart } = require('../take-scenario-parts.js');

const writer = path.join(__dirname, '..', 'write-test-cases-json.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-scn-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// シナリオの JSON(指摘の番号を持つ)を、take-scenario-parts.js の部分の JSON(指摘を key と same で持つ)に書き直す。前の回の JSON は渡さないので、same は 0 にする
function asPart(J) {
  const part = toPart(J);
  part.節.テストベースへの指摘 = part.節.テストベースへの指摘.map((r) => Object.assign({}, r, { same: 0 }));
  return part;
}
const casesPart = (J) => ({ テストケース: J.テストケース.map((tc) => JSON.parse(JSON.stringify(tc).replace(/指摘-(\d+)/g, '指摘-新-$1'))) });
const put = (name, o) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(o)); return p; };
const run = (out, ...parts) => spawnSync(process.execPath, [writer, out, ...parts], { encoding: 'utf8' });

for (const stage of ['結合', '総合']) {
  test(`${stage}: シナリオの部分とテストケースの部分から、シナリオ入りの JSON を書き、網羅の行にテストケースの ID を足す`, () => {
    const full = withCases(stage);
    const scn = scenarioOnly(stage);
    const out = path.join(tmp, stage, `テストケース-${stage}.json`);
    const r = run(out, put(`s-${stage}.json`, asPart(scn)), put(`c-${stage}.json`, casesPart(full)));
    assert.equal(r.status, 0, r.stderr);
    const J = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual(validate(J), []);
    assert.deepEqual(check(J), []);
    assert.equal(J.シナリオ.length, 3);
    assert.equal(J.テストケース.length, 6);
    assert.ok(J.テストケース.every((tc) => /^SC-\d+$/.test(tc.シナリオ)));
    const row = J.節.網羅.find((x) => x.確かめるべきもの === '出荷前の取消');
    assert.deepEqual(row.テストケース, ['TC-005', 'TC-006']);
    assert.equal(row.網羅, '○');
    const none = J.節.網羅.find((x) => x.確かめるべきもの === '出荷後の取消');
    assert.equal(none.網羅, '×');
    assert.equal(J.節.今回の状態.これまでに振った最大の番号.SC, 3);
  });
}

test('シナリオだけの部分(テストケースの部分なし)は、テストケース 0 件の JSON として書ける', () => {
  const out = path.join(tmp, 'zero', 'テストケース-結合.json');
  const r = run(out, put('only.json', asPart(scenarioOnly('結合'))));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).テストケース.length, 0);
});

test('JSON にないシナリオの ID を持つテストケースがあると、JSON を書かない', () => {
  const full = withCases('結合');
  full.テストケース[0].シナリオ = 'SC-099';
  const out = path.join(tmp, 'bad', 'テストケース-結合.json');
  const r = run(out, put('s-bad.json', asPart(scenarioOnly('結合'))), put('c-bad.json', casesPart(full)));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /SC-099/);
  assert.equal(fs.existsSync(out), false);
});

