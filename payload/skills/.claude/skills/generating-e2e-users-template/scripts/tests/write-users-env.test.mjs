#!/usr/bin/env node
// 目的: write-users-env.mjs が、雛形を埋めて利用者ごとの 3 行を書くか、既にある users.env を開かず、書き換えず、中の値を標準出力にも標準エラーにも出さないか、secrets/ か git の除外のファイルに書けないときに、別の方法で書かずに理由を出して 2 で終わるか、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/write-users-env.mjs、スキルの assets/users.env.template と、確かめる.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { fillTemplate } from '../write-users-env.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const run = (...args) => spawnSync(process.execPath, [path.join(here, '..', 'write-users-env.mjs'), ...args], { encoding: 'utf8' });
// 権限で書けない状態は、Windows と、管理者の権限で流したときには作れない
const NO_MODE = process.platform === 'win32' || process.getuid() === 0 ? '権限で書けない状態を作れない' : false;

// 架空のアプリと、利用者 1 人の一覧を持つ一時フォルダを作り、fn に渡し、終わったら消す
function withApp(fn) {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-users-env-test-'));
  try {
    const repo = path.join(root, 'app');
    const tmp = path.join(root, 'work');
    fs.mkdirSync(repo);
    fs.mkdirSync(tmp);
    spawnSync('git', ['init', '-q', repo]);
    fs.writeFileSync(path.join(tmp, '利用者の一覧.json'), JSON.stringify({ declared: null, users: [{ name: 'ADMIN', id: 'admin', role: '管理者', evidence: { path: 'a.md', line: 1 }, password: null }], outside: [] }));
    fn({ repo, tmp, env: path.join(repo, 'e2e', 'secrets', 'users.env') });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('雛形に、利用者ごとの 3 行を書く', () => {
  const template = fs.readFileSync(path.join(here, '..', '..', 'assets', 'users.env.template'), 'utf8');
  const { text } = fillTemplate(template, { users: [{ name: 'ADMIN', id: 'admin', role: "店$'長" }] });
  for (const s of ['E2E_USER_ADMIN_ID=admin', 'E2E_USER_ADMIN_ROLE="店$\'長"', 'E2E_USER_ADMIN_PASSWORD=\n']) assert.ok(text.includes(s), `雛形に「${s.trim()}」を書く(${text})`);
});

test('既にある users.env は、開かず、書き換えず、中の値を出さない', { skip: AJV_SKIP || NO_MODE }, () => withApp(({ repo, tmp, env }) => {
  const secret = createHash('sha256').update('write-users-env').digest('hex').slice(0, 16);
  const before = `E2E_USER_ADMIN_PASSWORD=${secret}\n`;
  fs.mkdirSync(path.dirname(env), { recursive: true });
  fs.writeFileSync(env, before);
  // 読むことも書くこともできない権限にする。スクリプトがファイルを開くと失敗する
  fs.chmodSync(env, 0o000);
  const r = run(tmp, repo);
  assert.ok(r.status === 0 && r.stdout.includes('既にあるので、開かず、書かなかった'), `開かずに 0 で終わる(${r.stderr})`);
  assert.ok(!`${r.stdout}${r.stderr}`.includes(secret), '中の値を、標準出力にも標準エラーにも出さない');
  assert.equal(fs.statSync(env).mode & 0o777, 0, '権限を変えない');
  fs.chmodSync(env, 0o600);
  assert.equal(fs.readFileSync(env, 'utf8'), before, '中身を変えない');
}));

test('secrets/ に書けないときは、別の方法で書かずに、理由を出して 2 で終わる', { skip: AJV_SKIP || NO_MODE }, () => withApp(({ repo, tmp, env }) => {
  fs.mkdirSync(path.dirname(env), { recursive: true });
  fs.chmodSync(path.dirname(env), 0o500);
  const r = run(tmp, repo);
  fs.chmodSync(path.dirname(env), 0o700);
  assert.ok(r.status === 2 && r.stderr.includes('理由: ') && r.stderr.includes('users.env)') && r.stderr.includes('ユーザーが次にすること: '), `理由と次にすることを出して 2(${r.status} ${r.stderr})`);
  assert.equal(r.stdout, '', '書いたとは出さない');
  assert.deepEqual(fs.readdirSync(path.dirname(env)), [], 'secrets/ に何も書かない');
  assert.ok(!fs.existsSync(path.join(tmp, '書いた結果.json')), '書いた結果.json を書かない');
}));

test('git の除外のファイルに書けないときは、理由を出して 2 で終わる', { skip: AJV_SKIP || NO_MODE }, () => withApp(({ repo, tmp }) => {
  const info = path.join(repo, '.git', 'info');
  fs.mkdirSync(info, { recursive: true });
  fs.writeFileSync(path.join(info, 'exclude'), '# x\n');
  fs.chmodSync(path.join(info, 'exclude'), 0o400);
  const r = run(tmp, repo);
  assert.ok(r.status === 2 && r.stderr.includes('exclude)'), `2 で終わる(${r.status} ${r.stderr})`);
  assert.equal(fs.readFileSync(path.join(info, 'exclude'), 'utf8'), '# x\n', '除外のファイルを変えない');
}));

test('引数がないときは 2', () => {
  assert.equal(run().status, 2, '引数がないときは 2');
});
