#!/usr/bin/env node
// 目的: read-past-records.mjs が、実行日時のフォルダの 判定の記録.md の列「合否」が不合格か判定できないの行だけを出し、ないときは「なし」を出し、読めないときに中止の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-past-records.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-past-records-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'read-past-records.mjs'), ...a], { encoding: 'utf8' });
const record = ['# 判定の記録', '', '| ケースの番号 | 実行ごとの合否 | 合否 |', '|---|---|---|', '| 1 | S1-1: 合格 | 合格 |', '| 2 | S1-1: 不合格 | 不合格 |', '| 3 | なし | 判定できない |', '', '| 合格 | 不合格 | 判定できない |', '|---|---|---|', '| 1 | 1 | 1 |', ''].join('\n');

test('列「合否」が不合格か判定できないの行だけを出す', () => {
  const out = path.join(tmp, 'a');
  fs.mkdirSync(path.join(out, '2026-01-01-1000'), { recursive: true });
  fs.writeFileSync(path.join(out, '2026-01-01-1000', '判定の記録.md'), record);
  const r = run(out);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).map((x) => x['行']), ['| 2 | S1-1: 不合格 | 不合格 |', '| 3 | なし | 判定できない |']);
});

test('出力先のフォルダがないときは「なし」', () => {
  const r = run(path.join(tmp, 'none'));
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout), 'なし');
});

test('判定の記録.md がフォルダで読めないときは、終了コード 1 と中止の 2 行', () => {
  const out = path.join(tmp, 'b');
  fs.mkdirSync(path.join(out, '2026-01-01-1000', '判定の記録.md'), { recursive: true });
  const r = run(out);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*判定の記録\.md を読めない。\nユーザーが次にすること: /);
});

test('引数がないと終了コード 2', () => assert.equal(run().status, 2));
