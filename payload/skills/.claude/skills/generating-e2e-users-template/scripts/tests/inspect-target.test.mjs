#!/usr/bin/env node
// 目的: inspect-target.mjs が、git のリポジトリの中か外か、users.env と e2e のフォルダがあるか、git の除外に e2e/secrets/ があるかを、一時フォルダの 書く先.json と標準出力に出し、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/inspect-target.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'inspect-target.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'inspect-target-test-'));
try {
  const tmp = path.join(root, 'work');
  fs.mkdirSync(tmp);
  const repo = path.join(root, 'app');
  fs.mkdirSync(repo);
  spawnSync('git', ['init', '-q', repo]);
  let r = run(repo, tmp);
  assert.equal(r.status, 0, `git のリポジトリの中は 0(${r.stderr})`);
  const target = JSON.parse(r.stdout);
  assert.deepEqual([target.e2eExists, target.usersEnvExists, target.inGit, target.ignored], [false, false, true, false], 'e2e も users.env もなく、git の中で、除外されていない');
  assert.ok(fs.existsSync(path.join(tmp, '書く先.json')), '一時フォルダに 書く先.json を書く');
  const plain = path.join(root, 'plain');
  fs.mkdirSync(plain);
  assert.equal(JSON.parse(run(plain, tmp).stdout).inGit, false, 'git のリポジトリの外は inGit が false');
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('inspect-target.test.mjs: すべて合格');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
