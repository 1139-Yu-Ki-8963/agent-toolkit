#!/usr/bin/env node
// 目的: 決まり/check-written-files.sql が、users.env があり、権限が 600 で、e2e/secrets/ が git の除外に当たるときに 0、users.env がない、権限が違う、git の除外に当たらないときに 1、引数か 書いた結果.json がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/決まり/check-written-files.sql と scripts/inspect-target.mjs、、確かめる.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

// Ajv を使うスクリプトを通るので、Ajv 一式がそろわないときは飛ばす
test('決まり/check-written-files.sql の動き', { skip: AJV_SKIP }, () => {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
  const run = (tmpDir, repoDir) => spawnSync(process.execPath, [script, '決まり/check-written-files.sql', '--形', '書いた=../references/書いた結果.schema.json:2', '--事実', 'inspect-target.mjs', ...(tmpDir ? [`repo:=${repoDir}`, `書いた=${path.join(tmpDir, '書いた結果.json')}`] : [])], { encoding: 'utf8' });
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-files-test-'));
  try {
    const tmp = path.join(root, 'work');
    const repo = path.join(root, 'app');
    const env = path.join(repo, 'e2e', 'secrets', 'users.env');
    fs.mkdirSync(tmp);
    fs.mkdirSync(repo);
    spawnSync('git', ['init', '-q', repo]);
    assert.equal(run(tmp, repo).status, 2, '書いた結果.json がないときは 2');
    fs.writeFileSync(path.join(tmp, '書いた結果.json'), JSON.stringify({ written: true }));
    const broken = run(tmp, repo);
    assert.ok(broken.status === 2 && broken.stderr.includes('理由: ') && broken.stderr.includes('/usersEnv: 必須の欄がない') && broken.stderr.includes('ユーザーが次にすること: '), `書いた結果.json が形に合わないときは 2(${broken.stderr})`);
    fs.writeFileSync(path.join(tmp, '書いた結果.json'), JSON.stringify({ usersEnv: env, written: true, passwordLines: [], inGit: true, excludeFile: null, excludeAdded: false }));
    let r = run(tmp, repo);
    assert.ok(r.status === 1 && r.stderr.includes('users.env がない') && r.stderr.includes('ユーザーが次にすること: '), `users.env がないときは 1(${r.stderr})`);
    fs.mkdirSync(path.dirname(env), { recursive: true });
    fs.writeFileSync(env, 'E2E_USER_A_ID=a\n');
    fs.chmodSync(env, 0o644);
    r = run(tmp, repo);
    assert.ok(r.status === 1 && r.stderr.includes('git の除外に当たらない'), `除外されていないときは 1(${r.stderr})`);
    if (process.platform !== 'win32') assert.ok(r.stderr.includes('権限が 600 でなく 644'), `権限が違うときは 1(${r.stderr})`);
    fs.mkdirSync(path.join(repo, '.git', 'info'), { recursive: true });
    fs.writeFileSync(path.join(repo, '.git', 'info', 'exclude'), 'e2e/secrets/\n');
    // 前からあった users.env の権限は、スキルが変えないので見ない
    fs.writeFileSync(path.join(tmp, '書いた結果.json'), JSON.stringify({ usersEnv: env, written: false, passwordLines: [], inGit: true, excludeFile: null, excludeAdded: false }));
    assert.equal(run(tmp, repo).status, 0, '前からあった users.env は、権限を見ない');
    fs.writeFileSync(path.join(tmp, '書いた結果.json'), JSON.stringify({ usersEnv: env, written: true, passwordLines: [], inGit: true, excludeFile: null, excludeAdded: false }));
    fs.chmodSync(env, 0o600);
    r = run(tmp, repo);
    assert.ok(r.status === 0 && r.stdout.includes('確かめに合う'), `すべて合うときは 0(${r.stderr})`);
    assert.equal(run().status, 2, '引数がないときは 2');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
