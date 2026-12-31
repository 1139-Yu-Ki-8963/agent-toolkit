#!/usr/bin/env node
// 目的: test-env.mjs の node-version が、範囲の内と外の版を見分け、版の合う node で 0、合わない node で 127、実行できない node と引数の誤りで 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の test-env.mjs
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
import { satisfies } from '../test-env.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-env.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-node-version-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, 'node-version', ...a], { encoding: 'utf8' });
const fake = (version) => {
  const dir = path.join(tmp, version); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'node'), `#!/bin/sh\necho ${version}\n`); fs.chmodSync(path.join(dir, 'node'), 0o755);
  return dir;
};

test('範囲の境目の版を見分ける', () => {
  const range = '^20.19.0 || ^22.13.0 || >=24.0.0';
  for (const v of ['20.19.0', '20.20.1', '22.13.0', '24.0.0', '25.1.0']) assert.equal(satisfies(v, range), true, v);
  for (const v of ['18.0.0', '20.18.9', '21.0.0', '22.12.9', '23.5.0']) assert.equal(satisfies(v, range), false, v);
  assert.throws(() => satisfies('22.0.0', '~22.0.0'));
});

test('合う版は 0、合わない版は 127、実行できない node と引数の誤りは 2 で、中止の 2 行を出す', { skip: process.platform === 'win32' }, () => {
  assert.equal(run(fake('v99.0.0')).status, 0);
  const old = run(fake('v10.0.0'));
  assert.equal(old.status, 127);
  // 理由に、合わない版が出ることを確かめるため
  assert.match(old.stderr, /^理由: ない物: node.*10\.0\.0/m);
  const none = run(path.join(tmp, 'ない'));
  assert.equal(none.status, 2);
  // 次にすることの行が出ることを確かめるため
  assert.match(none.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run().status, 2);
});
