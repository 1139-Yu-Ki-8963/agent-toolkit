#!/usr/bin/env node
// 目的: SKILL.md の step 1-2 の、組み込みの DB(node:sqlite)を読み込めるかを確かめる 1 行のコマンドが、読み込めるときに終了コード 0、読み込めないときに終了コード 1 と、node の今の版と使える版と次にすることを標準エラーに出すかを確かめる
// 引数: なし
// 読むもの: ../../SKILL.md
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SCRIPTS } from './ledger-fixture.mjs';

const skill = fs.readFileSync(path.join(SCRIPTS, '..', 'SKILL.md'), 'utf8');
// 「node -e "…"」の 1 行のコマンドから、node -e に渡す文を取り出す
const m = /`node -e "(try\{require\('node:sqlite'\)\}catch[^"]*)"`/.exec(skill);

test('SKILL.md の step 1-2 は、組み込みの DB を読み込めるかを確かめる 1 行のコマンドを持つ', () => {
  assert.ok(m, 'コマンドがある');
  const step = skill.split('### step 1-2')[1].split('### step 1-3')[0];
  assert.ok(step.includes(m[0]), 'コマンドは step 1-2 にある');
});

test('組み込みの DB を読み込めるときは終了コード 0 になる', () => {
  const r = spawnSync(process.execPath, ['-e', m[1]], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('組み込みの DB を読み込めないときは、終了コード 1 で、今の版と使える版と次にすることを出す', () => {
  const r = spawnSync(process.execPath, ['-e', m[1]], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '--no-experimental-sqlite' } });
  assert.equal(r.status, 1, '読み込めない node では、止まる');
  assert.ok(r.stderr.includes(`node ${process.version}`), '今の版が出る');
  assert.ok(r.stderr.includes('22.13.0 以上'), '使える版が出る');
  assert.ok(r.stderr.includes('node を使える版にしてから、もう一度実行する'), '次にすることが出る');
});
