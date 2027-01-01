#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/check-users-env.sql(下書き= を渡す)が、「実行のたびに立てて止める」で 0、「起動済みのテスト専用の環境を使う」で 5(応答がないときは running.exitCode が 1)、下書きを読めないときと引数の誤りで 2 になるかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/まとめ.sql/check-users-env.sql と 環境の応答.mjs、2 つ上の assets/準備情報.json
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
const script = path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs');
const sample = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'assets', '準備情報.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-preparation-users-and-env-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (e2e, draft) => spawnSync(process.execPath, [script, '決まり/まとめ.sql/check-users-env.sql', '--事実', '../../共通/scripts/環境の応答.mjs', '見る:=すべて', `e2e:=${e2e}`, ...(draft === undefined ? [] : [`下書き=${draft}`])], { encoding: 'utf8' });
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

test('起動済みの形は 5 で、応答がないときは exitCode が 1', () => {
  const d = structuredClone(sample);
  d.categories['環境'].shape.shape.value = '起動済みのテスト専用の環境を使う';
  d.categories['環境'].shape.runningUrl.value = 'http://127.0.0.1:1/health';
  const draft = path.join(tmp, 'b.json');
  fs.writeFileSync(draft, JSON.stringify(d));
  const r = run(e2e, draft);
  assert.equal(r.status, 5, r.stderr);
  assert.equal(JSON.parse(r.stdout).running.exitCode, 1);
});

test('下書きを読めないときは 2 で、理由を出す', () => {
  const r = run(e2e, path.join(tmp, 'ない.json'));
  assert.equal(r.status, 2);
  // 標準エラーに、理由の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
  // 標準エラーに、ユーザーが次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('e2e のフォルダがないときと、引数が足りないか形が違うときは 2', () => {
  assert.equal(run(path.join(tmp, 'ない'), path.join(tmp, 'a.json')).status, 2);
  assert.equal(spawnSync(process.execPath, [script, '決まり/まとめ.sql/check-users-env.sql', '--事実', '../../共通/scripts/環境の応答.mjs', `下書き=${path.join(tmp, 'a.json')}`], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, '決まり/まとめ.sql/check-users-env.sql', '--事実', '../../共通/scripts/環境の応答.mjs', '見る:=すべて', `e2e:=${e2e}`, path.join(tmp, 'a.json')], { encoding: 'utf8' }).status, 2);
});

