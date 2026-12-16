#!/usr/bin/env node
// 目的: decide-input.mjs が、相対パスと先頭の ~ を絶対パスに直し、URL をそのまま残し、プロジェクトのフォルダを .git から決め、結果のフォルダの既定の値を作ることと、結果のフォルダが既にあるときと呼び出しの誤りのときに、終了コードと中止の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decide-input.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decide-input.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decide-input-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const repo = path.join(tmp, 'shop');
const work = path.join(repo, 'web');
fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
fs.mkdirSync(work, { recursive: true });

test('既定の値では、.git のあるフォルダをプロジェクトのフォルダにし、結果のフォルダを design-decision-results/<開始日時>/ にする', () => {
  const r = run('--cwd', work, '--rule', 'docs/color.md', '--rule', 'https://example.com/design/', '--rule', path.join('~', 'rules', 'a.md'));
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.ルールの場所の一覧, [`${work}/docs/color.md`, 'https://example.com/design/', `${os.homedir().split(path.sep).join('/')}/rules/a.md`]);
  assert.equal(j.プロジェクトのフォルダ, repo);
  assert.match(j.開始日時, /^\d{4}-\d{2}-\d{2}-\d{4}$/);
  assert.equal(j.結果のフォルダ, `${repo}/design-decision-results/${j.開始日時}/`);
});

test('プロジェクトのフォルダと結果のフォルダを渡したときは、その値を絶対パスにして使う', () => {
  const r = run('--cwd', work, '--rule', 'a.md', '--project', '..', '--result', 'out');
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.プロジェクトのフォルダ, repo);
  assert.equal(j.結果のフォルダ, `${work}/out/`);
});

test('結果のフォルダが既にあるときは、終了コード 1 と中止の 2 行', () => {
  fs.mkdirSync(path.join(work, 'done'));
  const r = run('--cwd', work, '--rule', 'a.md', '--result', 'done');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 結果のフォルダ .+done\/ が既にある。\nユーザーが次にすること: .+/);
});

test('ルールの場所がないときと、知らない引数のときは、終了コード 2 と中止の 2 行', () => {
  let r = run('--cwd', work);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  r = run('--cwd', work, '--rule', 'a.md', '--x', 'y');
  assert.equal(r.status, 2);
});
