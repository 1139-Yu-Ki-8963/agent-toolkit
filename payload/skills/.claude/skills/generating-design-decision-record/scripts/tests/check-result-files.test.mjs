#!/usr/bin/env node
// 目的: check-result-files.mjs が、結果のフォルダのファイルがないとき、空のとき、JSON が形のファイルに合わないときに、終了コード 1 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-result-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-result-files.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-result-files-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('あって空でないファイルは通り、ないファイルと空のファイルは終了コード 1 で止まる', () => {
  fs.writeFileSync(path.join(D, '.gitignore'), '*\n');
  const lacking = run(D, '--page');
  assert.equal(lacking.status, 1);
  assert.match(lacking.stderr, /決定の選択\.html がない/);
  assert.match(lacking.stderr, /\nユーザーが次にすること: /);
  fs.writeFileSync(path.join(D, '決定の選択.html'), '\n');
  assert.match(run(D, '--page').stderr, /決定の選択\.html が空である/);
  fs.writeFileSync(path.join(D, '決定の選択.html'), '<!doctype html>');
  const ok = run(D, '--page');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, '確かめたファイル: 2 件\n');
  assert.equal(run(D).status, 2);
  assert.equal(run(D, '--other').status, 2);
});

test('決定の選択と承認の記録の JSON は、形のファイルに合わないと終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  for (const name of ['決定の選択.json', '承認の記録.json']) {
    fs.writeFileSync(path.join(D, name), '{}');
    const r = run(D, '--answer');
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes(`${name} の /`) && r.stderr.includes('必須の欄がない'), r.stderr);
  }
});
