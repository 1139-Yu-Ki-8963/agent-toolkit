#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 route-preparation-env の login が 0、5、6 を、stop が 0、5 を、ask が 0、5 を、準備情報の下書きと secrets の利用者のとおりに返し、引数の誤りで 2 になるかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の e2eを動かす.mjs の行 route-preparation-env と 決まり/まとめ.sql/check-users-env.sql、2 つ上の assets/準備情報.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(here, '..', '決まり/e2eを動かす.json');
const sample = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'assets', '準備情報.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'route-preparation-env-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, table, 'route-preparation-env', ...a], { encoding: 'utf8' });
const write = (name, change) => {
  const d = structuredClone(sample);
  change(d.categories);
  const p = path.join(tmp, name);
  fs.writeFileSync(p, JSON.stringify(d));
  return p;
};
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });

test('login: 追加できる形は 0、追加できないで既にある利用者がいれば 5、いなければ 6', () => {
  assert.equal(run('login', write('a.json', () => {}), e2e).status, 0);
  const no = write('b.json', (c) => { c['アカウント'].addMethod.value = '追加できない: アプリの標準の文書が利用者を追加することを禁じる'; });
  assert.equal(run('login', no, e2e).status, 6);
  fs.writeFileSync(path.join(e2e, 'secrets', 'users.env'), 'E2E_USER_A_ID=a\nE2E_USER_A_ROLE=店員\nE2E_USER_A_PASSWORD=p\n');
  assert.equal(run('login', no, e2e).status, 5);
});

test('stop: 立てて止める形は 0、起動済みの形は 5', () => {
  assert.equal(run('stop', write('c.json', () => {}), e2e).status, 0);
  assert.equal(run('stop', write('d.json', (c) => { c['環境'].shape.shape.value = '起動済みのテスト専用の環境を使う'; }), e2e).status, 5);
});

test('ask: 追加できない件があり、まだ聞いていないと 0、聞いたあとか、件がないと 5', () => {
  const p = path.join(tmp, '追加する利用者とデータの決定.json');
  fs.writeFileSync(p, JSON.stringify({ 追加するもの: [{ 手段: '追加できない' }, { 手段: 'データベース' }] }));
  assert.equal(run('ask', p, 'なし').status, 0);
  assert.equal(run('ask', p, '追加した').status, 5);
  fs.writeFileSync(p, JSON.stringify({ 追加するもの: [{ 手段: 'データベース' }] }));
  assert.equal(run('ask', p, 'なし').status, 5);
});

test('引数の誤りと読めない下書きは 2', () => {
  assert.equal(run('other', 'x', e2e).status, 2);
  const r = run('stop', path.join(tmp, 'ない.json'), e2e);
  assert.equal(r.status, 2);
  // 「理由: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
});
