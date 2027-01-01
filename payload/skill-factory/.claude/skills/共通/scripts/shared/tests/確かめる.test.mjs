// 確かめる.mjs: 決まりと形の確かめの終了コードと、呼び出しの誤り
import test from 'node:test';
import assert from 'node:assert/strict';
import { node, put, runner, tmp } from './部品.mjs';

const 決まり = "CREATE TABLE 要る入力(名前 TEXT); INSERT INTO 要る入力 VALUES ('n'); CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '値', 'n が小さい', 'n を大きくする', 1 FROM ファイル WHERE 名前 = 'n' AND 中身 ->> '$.n' < 2;";

test('決まりの .sql: 問題がなければ 0、あれば 1 と理由、入力が足りなければ 2', (t) => {
  const d = tmp(t), rules = put(d, 'r.sql', 決まり);
  const ok = node([runner, rules, `n=${put(d, 'ok.json', { n: 2 })}`]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).合否, '合格');
  const ng = node([runner, rules, `n=${put(d, 'ng.json', { n: 1 })}`]);
  assert.equal(ng.status, 1);
  assert.deepEqual(JSON.parse(ng.stdout).問題, [{ 場所: '値', 理由: 'n が小さい', 直し方: 'n を大きくする' }]);
  const lack = node([runner, rules]);
  assert.equal(lack.status, 2);
  assert.match(lack.stderr, /入力「n」が渡されていない/);
});

test('形: 合う JSON は 0、合わない JSON は 1、引数が足りなければ 2', (t) => {
  const d = tmp(t);
  const s = put(d, 's.json', { type: 'object', additionalProperties: false, required: ['a'], properties: { a: { type: 'string', minLength: 1 } } });
  assert.equal(node([runner, '形', s, put(d, 'ok.json', { a: 'x' })]).status, 0);
  const ng = node([runner, '形', s, put(d, 'ng.json', { a: 1 })]);
  assert.equal(ng.status, 1, ng.stderr);
  assert.match(ng.stderr, /\/a/);
  assert.equal(node([runner, '形', s]).status, 2);
});
