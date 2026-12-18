#!/usr/bin/env node
// 目的: check-prerequisites.mjs の、e2e/ がないとき、必要なファイルがないとき、準備の検査に合格していないとき、調べる skill の結果がないときの終了コード 1 と案内(setting-up-e2e-test-harness、reporting-repository-design-inventory)、補った版でないいちばん新しい結果を選ぶこと、元の結果の指紋の書き出しを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-prerequisites.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { NEED, check } from '../check-prerequisites.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-prerequisites-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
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

test('調べる skill の結果がないときは、先に流す案内を返し、あるときは補った版でない最新の結果を選ぶ', () => {
  assert.match(check(project('noresult')).next, /reporting-repository-design-inventory を先に流す/);
  const p = project('ok', { results: [['2026-01-01-0000', { a: 1 }], ['2026-01-02-0000', { 画面の測定: {} }]] });
  assert.equal(path.basename(check(p).original), '2026-01-01-0000');
});

test('コマンドは、合格のときに元の結果の指紋を書き、合格でないときは終了コード 1 で理由を出す', { skip: AJV_SKIP }, () => {
  const p = project('cli', { results: [['2026-01-01-0000', { a: 1 }]] });
  const t = path.join(tmp, 'temp');
  fs.mkdirSync(t);
  const ok = spawnSync(process.execPath, [path.join(HERE, '..', 'check-prerequisites.mjs'), p, t], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(JSON.parse(fs.readFileSync(path.join(t, '元の結果の指紋.json'), 'utf8')).json, /^[0-9a-f]{64}$/);
  const ng = spawnSync(process.execPath, [path.join(HERE, '..', 'check-prerequisites.mjs'), path.join(tmp, 'none'), t], { encoding: 'utf8' });
  assert.equal(ng.status, 1);
  assert.match(ng.stderr, /理由: /);
  assert.match(ng.stderr, /ユーザーが次にすること: /);
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'check-prerequisites.mjs')], { encoding: 'utf8' }).status, 2);
});
