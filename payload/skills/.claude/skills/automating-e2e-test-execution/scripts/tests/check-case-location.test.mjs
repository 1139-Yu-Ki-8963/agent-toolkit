#!/usr/bin/env node
// 目的: check-case-location.mjs が、場所のファイル(テストケースの場所.json)が依頼のテストケースの JSON を指し、JSON がスキーマの形を満たし欄「工程」が引数と同じときに 0、場所のファイルがないか違う JSON を指すときと JSON が形を満たさないときに 1、呼び出しの誤りと JSON がないときに 2 で終わり、中止のときに「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-case-location.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { caseJsonFromRows, writePlace } from './case-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-case-location.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-case-location-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const e2e = path.join(tmp, 'app', 'e2e');
const json = path.join(tmp, 'docs', 'テストケース-結合.json');
const placeFile = path.join(e2e, 'cases', '結合', 'テストケースの場所.json');
fs.mkdirSync(path.dirname(json), { recursive: true });
const ROW = '| TC-001 | 対象 | 観点 | こと | 技法 | だれ: 店員。画面: 注文の一覧(/orders)。データ: 注文が 1 件ある。 | なし | 値 | 1. 押す。 | 1. 出る。 |  |  |  |  |  |';
const write = (obj = caseJsonFromRows([ROW], '結合')) => fs.writeFileSync(json, JSON.stringify(obj, null, 2));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', cwd: tmp });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('場所のファイルの欄が依頼の JSON の絶対パスで、JSON が形を満たすなら 0 で、相対パスの依頼も同じに扱う', () => {
  write();
  writePlace(e2e, '結合', json);
  const r = run(e2e, '結合', 'docs/テストケース-結合.json');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `テストケースの JSON: ${json}`);
});

test('場所のファイルが違う JSON を指すときと、ないときは 1 で、2 行を出す', () => {
  write();
  writePlace(e2e, '結合', '/other/テストケース-結合.json');
  let r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.match(r.stderr, /setting-up-e2e-test-data が準備した JSON\(\/other\/テストケース-結合\.json\)/);
  fs.rmSync(placeFile);
  r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /準備した JSON\(なし\)/);
});

test('欄「工程」が引数の工程と違うときと、スキーマの形を満たさないときは 1 で、外れた欄の名前を出す', () => {
  write(caseJsonFromRows([ROW], '単体'));
  writePlace(e2e, '結合', json);
  let r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.match(r.stderr, /欄「工程」が 単体 で、引数の工程 結合 と違う/);
  const bad = caseJsonFromRows([ROW], '結合');
  delete bad.テストケース[0].準備;
  write(bad);
  r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /スキーマの形を満たさない\(.*準備: 必須の欄がない/);
  assert.match(r.stderr, /^ユーザーが次にすること: designing-black-box-test-cases でテストケースの JSON を作り直し/m);
  fs.writeFileSync(json, '{');
  r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /JSON として読めない/);
});

test('JSON がないときと、引数が足りないか工程が区切りの字を持つときは 2 で、2 行を出す', () => {
  write();
  let r = run(e2e, '結合', path.join(tmp, 'ない.json'));
  assert.equal(r.status, 2);
  twoLines(r);
  r = run(e2e, '結合');
  assert.equal(r.status, 2);
  twoLines(r);
  assert.equal(run(e2e, '../x', json).status, 2);
});
