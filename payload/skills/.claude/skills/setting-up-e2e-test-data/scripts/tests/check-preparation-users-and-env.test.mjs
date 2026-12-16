#!/usr/bin/env node
// 目的: check-preparation-users-and-env.mjs が、「実行のたびに立てて止める」で 0、「起動済みのテスト専用の環境を使う」で 3(応答がないときは running.exitCode が 1)、下書きを読めないときと引数の誤りで 2 になるかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-preparation-users-and-env.mjs と check-users-env.mjs、2 つ上の assets/準備情報.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-preparation-users-and-env.mjs');
const sample = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'assets', '準備情報.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-preparation-users-and-env-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(path.join(e2e, 'secrets'), { recursive: true });
fs.writeFileSync(path.join(e2e, 'secrets', 'users.env'), 'E2E_USER_STAFF_ID=staff\nE2E_USER_STAFF_ROLE=店員\nE2E_USER_STAFF_PASSWORD=x\n');

test('実行のたびに立てて止める形は 0 で、利用者の結果を持つ', () => {
  const draft = path.join(tmp, 'a.json');
  fs.writeFileSync(draft, JSON.stringify(sample));
  const r = run(e2e, draft);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.users.users.length, 1);
  assert.equal(j.running, null);
  assert.ok(!r.stdout.includes('"x"'), 'パスワードの字を出さない');
});

test('起動済みの形は 3 で、応答がないときは exitCode が 1', () => {
  const d = structuredClone(sample);
  d.categories['環境'].shape.shape.value = '起動済みのテスト専用の環境を使う';
  d.categories['環境'].shape.runningUrl.value = 'http://127.0.0.1:1/health';
  const draft = path.join(tmp, 'b.json');
  fs.writeFileSync(draft, JSON.stringify(d));
  const r = run(e2e, draft);
  assert.equal(r.status, 3, r.stderr);
  assert.equal(JSON.parse(r.stdout).running.exitCode, 1);
});

test('下書きを読めないときは 2 で、理由を出す', () => {
  const r = run(e2e, path.join(tmp, 'ない.json'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: /m);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('e2e のフォルダがないときと引数が足りないときは 2', () => {
  assert.equal(run(path.join(tmp, 'ない'), path.join(tmp, 'a.json')).status, 2);
  assert.equal(run(e2e).status, 2);
});

test('md の呼び名が _ROLE と同じ字でないときは、呼び名を含む _ROLE を候補に出し、候補が 1 つでも決めない', () => {
  const dir = path.join(tmp, 'cand', 'e2e');
  fs.mkdirSync(path.join(dir, 'secrets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'secrets', 'users.env'), [
    'E2E_USER_A_ID=a', 'E2E_USER_A_ROLE=店長(北店)', 'E2E_USER_A_PASSWORD=pw1111',
    'E2E_USER_B_ID=b', 'E2E_USER_B_ROLE=店員', 'E2E_USER_B_PASSWORD=pw2222',
  ].join('\n') + '\n');
  const md = path.join(tmp, 'cand', 'cases.md');
  fs.writeFileSync(md, '| ID | 前提条件 |\n|---|---|\n| TC-001 | だれ: 店長。 |\n| TC-002 | だれ: 店員。 |\n| TC-003 | だれ: 客。 |\n');
  const draft = path.join(tmp, 'cand', 'd.json');
  fs.writeFileSync(draft, JSON.stringify(sample));
  const r = run(dir, draft, md);
  assert.equal(r.status, 0, r.stderr);
  const u = JSON.parse(r.stdout).users;
  assert.deepEqual(u.roleCandidates, [{ 呼び名: '店長', 候補の役割: ['店長(北店)'] }]);
  assert.deepEqual(u.missingRoles, ['店長', '客']);
  assert.ok(!r.stdout.includes('pw1111'), 'パスワードの字を出さない');
});
