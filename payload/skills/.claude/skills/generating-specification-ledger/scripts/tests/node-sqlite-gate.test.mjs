#!/usr/bin/env node
// 目的: SKILL.md の step 1-2 が持つ、node の組み込みの DB(node:sqlite)を読み込めるかを確かめる 1 行のコマンドが、読み込めるときに終了コード 0、読み込めないときに終了コード 1 で、理由に今の node の版と使える版と次にすることを標準エラーに出すかを確かめる
// 引数: なし
// 読むもの: ../../SKILL.md
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const skill = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'SKILL.md'), 'utf8');

test('組み込みの DB を読み込めるかを確かめるコマンド', () => {
  // step 1-2 の節から、node -e "<コード>" の形のコマンドを取り出す
  const step = skill.split('### step 1-2')[1].split('### step 1-3')[0];
  const m = /`node -e "(try\{require\('node:sqlite'\)\}[^`]*)"`/.exec(step);
  assert.ok(m, 'step 1-2 に、node:sqlite を読み込むコマンドがある');
  const run = (env) => spawnSync(process.execPath, ['-e', m[1]], { encoding: 'utf8', env: { ...process.env, ...env } });
  const loadable = spawnSync(process.execPath, ['-e', "require('node:sqlite')"], { encoding: 'utf8' }).status === 0;
  if (loadable) assert.equal(run({}).status, 0, '読み込めるとき');
  // NODE_OPTIONS の --no-experimental-sqlite は、node:sqlite を読み込めない状態を作る
  const r = run({ NODE_OPTIONS: '--no-experimental-sqlite' });
  assert.equal(r.status, 1, '読み込めないとき');
  assert.ok(r.stderr.includes(process.version), `今の版を出す: ${r.stderr}`);
  assert.ok(r.stderr.includes('22.13.0 以上'), '使える版を出す');
  assert.ok(r.stderr.includes('node を使える版にしてから、もう一度実行する'), '次にすることを出す');
});
