#!/usr/bin/env node
// 目的: write-prep-decision-files.mjs が、決定の中身のファイルを書き、前からあり中身が違うファイルで終了コード 4 を返し、--yes で書き、このスキルが書かないファイルを持つ決定で 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-prep-decision-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-prep-decision-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-decision-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
let k = 0;
const setup = (contents) => {
  const base = path.join(tmp, `c${k++}`); const e2e = path.join(base, 'e2e'); fs.mkdirSync(path.join(e2e, 'lib'), { recursive: true });
  const file = path.join(base, '決定.json'); fs.writeFileSync(file, JSON.stringify({ '決めたファイル': Object.keys(contents), '中身': contents }));
  return { e2e, file, list: path.join(base, 'list.json') };
};

test('ないファイルを書き、2 回目は同じなので書かない', () => {
  const s = setup({ 'cases/結合/準備の確かめ.e2e.ts': '// 結合\n', 'lib/fixtures.ts': 'export const test = 1;\n' });
  let r = run(s.file, s.e2e, s.list);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).written, ['cases/結合/準備の確かめ.e2e.ts', 'lib/fixtures.ts']);
  r = run(s.file, s.e2e, s.list);
  assert.equal(r.status, 0); assert.deepEqual(JSON.parse(r.stdout).written, []);
});

test('前からあり中身が違うファイルは 4 で書かず、--yes で書く', () => {
  const s = setup({ 'lib/users.mjs': 'export const users = [];\n', 'lib/services/orders.ts': 'export {};\n' });
  fs.writeFileSync(path.join(s.e2e, 'lib/users.mjs'), '// 前\n');
  let r = run(s.file, s.e2e, s.list);
  // 上書きするファイル lib/users.mjs の行が出ることを確かめるため
  assert.equal(r.status, 4); assert.match(r.stdout, /^上書き: lib\/users.mjs$/m);
  assert.equal(fs.readFileSync(path.join(s.e2e, 'lib/users.mjs'), 'utf8'), '// 前\n');
  r = run(s.file, s.e2e, s.list, '--yes');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(s.e2e, 'lib/users.mjs'), 'utf8'), 'export const users = [];\n');
});

test('setting-up-e2e-test-harness が書くファイルを持つ決定は、書かずに 2 で、そのスキルを案内する', () => {
  for (const rel of ['e2e.config.ts', 'lib/data.ts', 'lib/auth.setup.e2e.ts', 'lib/準備の確かめ.e2e.ts', 'lib/run-e2e.mjs', 'package.json']) {
    const s = setup({ [rel]: 'x\n', 'lib/fixtures.ts': 'y\n' });
    const r = run(s.file, s.e2e, s.list, '--yes');
    // 仕組みを作るスキルを案内するエラーが出ることを確かめるため
    assert.equal(r.status, 2, rel); assert.match(r.stderr, /setting-up-e2e-test-harness/);
    assert.ok(!fs.existsSync(path.join(s.e2e, 'lib/fixtures.ts')), `${rel} のときは何も書かない`);
  }
});

test('決定の JSON を読めないときと引数の誤りは 2', () => {
  const r = run(path.join(tmp, 'ない.json'), tmp, path.join(tmp, 'l.json'));
  // ユーザーが次にすることの行が出ることを確かめるため
  assert.equal(r.status, 2); assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'ない.json'), tmp, 'sqlite', path.join(tmp, 'l.json')).status, 2);
});
