#!/usr/bin/env node
// 目的: check-test-harness.mjs が、仕組みのファイルがそろうときに 0、足りないか準備情報が JSON として読めないときに 1 と案内の 2 行、引数の誤りに 2 で終わることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-test-harness.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-test-harness.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-test-harness-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const make = (name) => {
  const e2e = path.join(tmp, name, 'e2e');
  for (const d of ['info', 'lib', 'node_modules']) fs.mkdirSync(path.join(e2e, d), { recursive: true });
  for (const f of ['e2e.config.ts', 'package.json', 'lib/users.mjs', 'lib/準備の確かめ.e2e.ts']) fs.writeFileSync(path.join(e2e, f), '\n');
  fs.writeFileSync(path.join(e2e, 'info/準備情報.json'), '{}\n');
  return path.join(tmp, name);
};

test('仕組みのファイルがそろうときは 0', () => {
  assert.equal(run(make('all')).status, 0);
});

test('足りないファイルを理由に並べ、setting-up-e2e-test-harness を案内して 1 で終わる', () => {
  const repo = make('lack');
  fs.rmSync(path.join(repo, 'e2e', 'lib', '準備の確かめ.e2e.ts'));
  fs.rmSync(path.join(repo, 'e2e', 'node_modules'), { recursive: true });
  const r = run(repo);
  assert.equal(r.status, 1);
  // 理由の行が、足りないファイルとフォルダの名前を出すことを確かめるため
  assert.match(r.stderr, /^理由: e2e\/lib\/準備の確かめ\.e2e\.ts、e2e\/node_modules がない。$/m);
  // 次にすることの行が、仕組みを作るスキルを案内することを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: setting-up-e2e-test-harness で、E2E テストを実行する仕組みを作ってから、もう一度依頼する。$/m);
  assert.equal(run(path.join(tmp, 'ない')).status, 1);
});

test('準備情報が JSON として読めないときは 1', () => {
  const repo = make('broken');
  fs.writeFileSync(path.join(repo, 'e2e', 'info', '準備情報.json'), '{');
  const r = run(repo);
  // 壊れた JSON を読めないというエラーが出ることを確かめるため
  assert.equal(r.status, 1); assert.match(r.stderr, /JSON として読めない/);
});

test('引数の誤りは 2', () => {
  assert.equal(run().status, 2);
  assert.equal(run(tmp, 'x').status, 2);
});
