#!/usr/bin/env node
// 目的: 決まり/前提の確かめ.sql の、e2e/ がないとき、必要なファイルがないとき、準備の検査に合格していないとき、調べるスキルの結果がないときの終了コード 1 と案内(setting-up-e2e-test-harness、reporting-repository-design-inventory)、補った版でないいちばん新しい結果を選ぶこと、元の結果の指紋の書き出しを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/前提の確かめ.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { prerequisites } from './augmented-base.mjs';
import { packInventory } from '../../../共通/scripts/inventory-file.mjs';
import { sampleInventory } from '../make-sample.mjs';

// 決まり/前提の確かめ.sql が e2e/ の下にあることを確かめるファイル
const NEED = ['e2e.config.ts', 'lib/run-e2e.mjs', 'lib/users.mjs', 'lib/auth.setup.e2e.ts', 'info/準備情報.json', 'info/記録.json', 'node_modules/e2e/package.json'];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), '前提の確かめ-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const temp = path.join(tmp, 'temp');
fs.mkdirSync(temp);
// 確かめが外れたときの、理由と次にすることの 2 行
const check = (root) => { const r = prerequisites(root, temp); assert.equal(r.status, 1, r.stderr); const [, reason, next] = r.stderr.match(/^理由: (.+)\nユーザーが次にすること: (.+)\n$/); return { reason, next }; };
const put = (root, rel, text = '') => { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const info = (last) => JSON.stringify({ プロジェクトが持つ部品: [{ file: 'lib/users.mjs', lastCheck: last }] });
function project(name, { last = '合格', results = [] } = {}) {
  const root = path.join(tmp, name);
  fs.mkdirSync(root, { recursive: true });
  for (const f of NEED) put(root, `e2e/${f}`, f === 'info/準備情報.json' ? info(last) : '');
  for (const [d, body] of results) put(root, `design-inventory-results/${d}/画面の見た目の現状調査結果.json`, JSON.stringify(body));
  return root;
}

test('e2e/ がないときは、E2E の仕組みを作る案内を返す', () => {
  const root = path.join(tmp, 'none');
  fs.mkdirSync(root);
  assert.match(check(root).next, /setting-up-e2e-test-harness で E2E テストを実行する仕組みを作る/);
});

test('必要なファイルがないときと、準備の検査に合格していないときは、同じ案内を返す', () => {
  const a = project('lack', { results: [['2026-01-01-0000', {}]] });
  fs.rmSync(path.join(a, 'e2e', 'lib', 'users.mjs'));
  assert.match(check(a).reason, /users\.mjs がない/);
  const b = project('fail', { last: '不合格: 件数が戻らない', results: [['2026-01-01-0000', {}]] });
  assert.match(check(b).reason, /準備の検査に合格していない/);
  assert.match(check(b).next, /setting-up-e2e-test-harness/);
});

test('e2e/ の準備のうち node_modules の中だけがないときは、入れてよいかを聞く 127 を返す', () => {
  const root = project('nomodules', { results: [['2026-01-01-0000', packInventory(sampleInventory())]] });
  fs.rmSync(path.join(root, 'e2e', 'node_modules'), { recursive: true });
  const r = prerequisites(root, temp);
  assert.equal(r.status, 127, r.stderr);
  assert.match(r.stderr, /入れてよいかを 1 回だけ聞き/);
  fs.rmSync(path.join(root, 'e2e', 'lib', 'users.mjs'));
  assert.match(check(root).reason, /users\.mjs、node_modules\/e2e\/package\.json がない/);
});

test('調べるスキルの結果がないときは、先に流す案内を返し、あるときは補った版でない最新の結果を選ぶ', () => {
  assert.match(check(project('noresult')).next, /reporting-repository-design-inventory を先に流す/);
  const p = project('ok', { results: [['2026-01-01-0000', packInventory(sampleInventory())], ['2026-01-02-0000', { 画面の測定: {} }]] });
  put(p, 'app/css/main.css', '/* 1 */\nbody {\n  color: #333333;\n  font-size: 14px;\n}\n');
  const r = prerequisites(p, temp);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(path.basename(JSON.parse(r.stdout).元の結果のフォルダ), '2026-01-01-0000');
});

test('いちばん新しい結果が古い形のときは、前の日時の結果を使わず、流し直す案内を返す', () => {
  const r = check(project('old', { results: [['2026-01-01-0000', packInventory(sampleInventory())], ['2026-01-02-0000', { 値: {} }]] }));
  assert.match(r.reason, /2026-01-02-0000.+古い形/);
  assert.match(r.next, /流し直す/);
});

test('いちばん新しい結果が JSON として読めないときは、前の日時の結果を使わずに止まる', () => {
  const p = project('broken', { results: [['2026-01-01-0000', packInventory(sampleInventory())]] });
  put(p, 'design-inventory-results/2026-01-02-0000/画面の見た目の現状調査結果.json', '{');
  const r = check(p);
  assert.match(r.reason, /2026-01-02-0000.+を読めない/);
  assert.match(r.next, /流し直す/);
});

test('コマンドは、合格のときに元の結果の指紋を書き、合格でないときは終了コード 1 で理由を出す', { skip: AJV_SKIP }, () => {
  const p = project('cli', { results: [['2026-01-01-0000', packInventory(sampleInventory())]] });
  put(p, 'app/css/main.css', '/* 1 */\nbody {\n  color: #333333;\n  font-size: 14px;\n}\n');
  const t = temp;
  const ok = prerequisites(p, t);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(JSON.parse(fs.readFileSync(path.join(t, '元の結果の指紋.json'), 'utf8')).json, /^[0-9a-f]{64}$/);
  put(p, 'app/css/main.css', 'body {}\n');
  const moved = prerequisites(p, t);
  assert.equal(moved.status, 1, '元の結果の引用が今のファイルと合わないときは、測る前に止まる');
  assert.match(moved.stderr, /引用が、今のファイルと合わない/);
  const ng = prerequisites(path.join(tmp, 'none'), t);
  assert.equal(ng.status, 1);
  assert.match(ng.stderr, /理由: /);
  assert.match(ng.stderr, /ユーザーが次にすること: /);
  assert.equal(prerequisites().status, 2);
});
