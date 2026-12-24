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
import { createRequire } from 'node:module';
import { caseJsonFromRows, writePlace } from './case-fixture.mjs';

const { assignIdentities } = createRequire(import.meta.url)('../check-test-cases-json.js');
const findingRow = (file, quote) => {
  const row = { 番号: 1, 種類: '矛盾', 場所: '注文の章', ファイル: file, 行: 1, 問題: '承認する人が 2 通りに読める。', 直し方の案: '承認する人を 1 つにする。', 確かめる相手: '担当者', 影響: '期待結果が決まらない。', 引用: quote, 指紋: { 'fileQuote/v1': `fileQuote/v1:${'0'.repeat(32)}` } };
  return { ...row, 識別: assignIdentities([row], '指摘')[0] };
};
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
// 中止の出力が、理由とユーザーが次にすることの 2 行を持つことを確かめるため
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
  // テストの準備で作った JSON と違う場所を指すと、準備した JSON の場所を出すことを確かめるため
  assert.match(r.stderr, /setting-up-e2e-test-data が準備した JSON\(\/other\/テストケース-結合\.json\)/);
  fs.rmSync(placeFile);
  r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  // 準備した JSON の記録がないときは、「なし」と出すことを確かめるため
  assert.match(r.stderr, /準備した JSON\(なし\)/);
});

test('欄「工程」が引数の工程と違うときと、スキーマの形を満たさないときは 1 で、外れた欄の名前を出す', () => {
  write(caseJsonFromRows([ROW], '単体'));
  writePlace(e2e, '結合', json);
  let r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  twoLines(r);
  // 欄「工程」と引数の工程が違うと、両方の値を出すことを確かめるため
  assert.match(r.stderr, /欄「工程」が 単体 で、引数の工程 結合 と違う/);
  const bad = caseJsonFromRows([ROW], '結合');
  delete bad.テストケース[0].準備;
  write(bad);
  r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  // 必須の欄がない JSON は、スキーマの違反として欄の名前を出すことを確かめるため
  assert.match(r.stderr, /スキーマの形を満たさない\(.*準備: 必須の欄がない/);
  // 次にすることとして、テストケースの JSON の作り直しを出すことを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: designing-black-box-test-cases でテストケースの JSON を作り直し/m);
  fs.writeFileSync(json, '{');
  r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  // 壊れた JSON は、JSON として読めないと出すことを確かめるため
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

test('指摘が 1 件あり、設計書が絶対パスで別のフォルダにある JSON は 0 で、引用の文が違うと 1', () => {
  const far = path.join(tmp, '離れた設計書', '注文.md');
  fs.mkdirSync(path.dirname(far), { recursive: true });
  fs.writeFileSync(far, '注文は、店長が承認する。\n');
  const obj = caseJsonFromRows([ROW], '結合');
  obj.節.テストベースへの指摘 = [findingRow(far, '店長が承認する')];
  write(obj);
  writePlace(e2e, '結合', json);
  let r = run(e2e, '結合', json);
  assert.equal(r.status, 0, r.stderr);
  obj.節.テストベースへの指摘 = [findingRow(far, '店員が承認する')];
  write(obj);
  r = run(e2e, '結合', json);
  assert.equal(r.status, 1);
  // 引用のない JSON は、引用がないと出すことを確かめるため
  assert.match(r.stderr, /引用がない/);
});
