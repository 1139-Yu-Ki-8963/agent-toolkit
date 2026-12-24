#!/usr/bin/env node
// 目的: inspect-target.mjs が、git のリポジトリの中か外か、users.env と e2e のフォルダがあるか、git の除外に e2e/secrets/ があるかを、一時フォルダの 書く先.json と標準出力に出し、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/inspect-target.mjs と、load-ajv.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { isNodeEnough } from '../inspect-target.mjs';

test('node の版が足りるかを決める', () => {
  const cases = { '18.20.0': false, '20.11.1': false, '20.12.0': true, '21.6.2': false, '21.7.0': true, '22.0.0': true, '26.1.0': true };
  for (const [version, expected] of Object.entries(cases)) assert.equal(isNodeEnough(version), expected, `node ${version}`);
});

// Ajv を使うスクリプトを通るので、Ajv 一式がそろわないときは飛ばす
test('inspect-target.mjs の動き', { skip: AJV_SKIP }, () => {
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
    assert.equal(target.excludeLine, 'e2e/secrets/', 'git のルートのアプリの除外の行は e2e/secrets/');
    // git のルートの下のフォルダのアプリでは、ルートからのパスを前に付け、git が記号として読む字に \\ を付ける
    const sub = path.join(repo, 'apps', 'shop[1]');
    fs.mkdirSync(sub, { recursive: true });
    assert.equal(JSON.parse(run(sub, tmp).stdout).excludeLine, 'apps/shop\\[1]/e2e/secrets/', 'git のルートの下のアプリの除外の行は、ルートからのパス');
    const plain = path.join(root, 'plain');
    fs.mkdirSync(plain);
    assert.equal(JSON.parse(run(plain, tmp).stdout).inGit, false, 'git のリポジトリの外は inGit が false');
    assert.equal(run().status, 2, '引数がないときは 2');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
