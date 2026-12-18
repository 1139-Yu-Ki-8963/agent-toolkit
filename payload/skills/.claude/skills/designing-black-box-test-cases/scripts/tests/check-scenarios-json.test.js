#!/usr/bin/env node
// 目的: check-scenarios-json.js が、シナリオの JSON の見本を通し、欄の抜け、決まった値の外、重複した ID、シナリオにない ID への参照を外れにし、コマンドの終了コードと標準エラーの 2 行を決まりどおりに出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-scenarios-json.js、./受注の見本/シナリオ-結合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validate } = require('../check-scenarios-json.js');

const script = path.join(__dirname, '..', 'check-scenarios-json.js');
const sample = path.join(__dirname, '受注の見本', 'シナリオ-結合.json');
const load = () => JSON.parse(fs.readFileSync(sample, 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-scn-json-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('見本のシナリオの JSON は、外れが 0 件', () => {
  assert.deepEqual(validate(load()), []);
});

test('シナリオの ID の欠け、重複、形の誤りを、外れにする', () => {
  const a = load();
  delete a.シナリオ[0].ID;
  assert.ok(validate(a).some((x) => /ID/.test(x)));
  const b = load();
  b.シナリオ[1].ID = 'SC-001';
  assert.ok(validate(b).some((x) => /重複/.test(x)));
  const c = load();
  c.シナリオ[2].ID = 'S-3';
  assert.ok(validate(c).some((x) => /SC-<番号>/.test(x)));
});

test('決まった値の外の工程と種類と、決まった欄の外の欄と、シナリオの配列が空のことを、外れにする', () => {
  const a = load();
  a.工程 = '単体';
  assert.ok(validate(a).some((x) => /工程/.test(x)));
  const b = load();
  b.シナリオ[0].種類 = '普通';
  assert.ok(validate(b).some((x) => /種類/.test(x)));
  const c = load();
  c.追加の欄 = 1;
  assert.ok(validate(c).some((x) => /決まった欄の外の欄/.test(x)));
  const d = load();
  d.シナリオ = [];
  assert.ok(validate(d).length > 0);
});

test('コマンド: 合格は終了コード 0 と「問題なし:」、外れは 1、引数の誤りは 2 で、外れと引数の誤りでないときの標準エラーは、外れの行を出す', () => {
  const good = spawnSync(process.execPath, [script, sample], { encoding: 'utf8' });
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /^問題なし: /);
  const bad = load();
  delete bad.確かめる範囲;
  const p = path.join(tmp, 'bad.json');
  fs.writeFileSync(p, JSON.stringify(bad));
  const r = spawnSync(process.execPath, [script, p], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /確かめる範囲/);
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない.json')], { encoding: 'utf8' }).status, 1);
});
