#!/usr/bin/env node
// 目的: compare-outputs.mjs が、3 つのファイルごとに「ない」「同じ」「違う」を出し、書く中身がないときに 2 で終わることを確かめる。
// 引数: なし
// 読むもの: 1 つ上の compare-outputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'compare-outputs.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'compare-outputs-test-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const put = (dir, rel, text) => { const f = path.join(tmp, dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
try {
  for (const f of ['users.env.template', 'fill-users-env.mjs', 'info/既存のアカウント.html']) put('out', f, `${f}\n`);
  put('dest', 'users.env.template', 'users.env.template\n');
  put('dest', 'fill-users-env.mjs', 'old\n');
  const r = run(path.join(tmp, 'out'), path.join(tmp, 'dest'));
  assert.equal(r.status, 0, '比べるのは 0 で終わる');
  assert.deepEqual(JSON.parse(r.stdout).map((x) => x.state), ['同じ', '違う', 'ない'], 'ファイルごとに同じ、違う、ないを出す');
  assert.equal(run(path.join(tmp, 'none'), path.join(tmp, 'dest')).status, 2, '書く中身がないときは 2');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('compare-outputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
