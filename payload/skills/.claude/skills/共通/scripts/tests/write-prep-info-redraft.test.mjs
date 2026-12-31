#!/usr/bin/env node
// 目的: build-preparation-info.mjs --redraft が、形に合う下書きで準備情報と E2E テスト準備情報を書き、同じときは書かず、形に合わない下書きで終了コード 1 と欄の行を出し、引数の誤りで 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-preparation-info.mjs --redraft、build-preparation-info.mjs、assets/準備情報.json(架空の準備情報)、このスキルのツールのフォルダ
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
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/build-preparation-info.mjs');
const sample = path.join(here, '..', '..', 'assets', '準備情報.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-info-redraft-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, '--redraft', ...a], { encoding: 'utf8' });

test('形に合う下書きは書き、2 回目は同じなので書かない', { skip: AJV_SKIP }, () => {
  const e2e = path.join(tmp, 'a', 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  const draft = path.join(tmp, 'a', '準備情報.json'); fs.copyFileSync(sample, draft);
  let r = run(draft, e2e);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).written, ['info/準備情報.json', 'reports/準備情報.html']);
  assert.ok(fs.existsSync(path.join(e2e, 'reports', '準備情報.html')));
  r = run(draft, e2e);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).written, []);
});

test('形に合わない下書きは 1 で何も書かず、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  const e2e = path.join(tmp, 'b', 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  const draft = path.join(tmp, 'b', '準備情報.json'); fs.writeFileSync(draft, JSON.stringify({ meta: 1 }));
  const r = run(draft, e2e);
  assert.equal(r.status, 1); assert.ok(r.stdout.trim().length > 0);
  assert.ok(!fs.existsSync(path.join(e2e, 'info', '準備情報.json')));
  const u = run();
  // 終了コード 2 で、理由の行が出ることを確かめるため
  assert.equal(u.status, 2); assert.match(u.stderr, /^理由: /m);
});
