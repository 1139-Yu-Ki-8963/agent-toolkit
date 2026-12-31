#!/usr/bin/env node
// 目的: 決まり/register-hook.sql が、登録を追加した下書きを作り、同じ登録が既にあるときは今の中身のままの下書きを作り、ほかの設定を残し、プロジェクトの settings.json を書き換えないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/決まり/register-hook.sql、../共通/scripts/shared/書き出す.mjs
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MATCHER = 'Write|Edit';
const COMMAND = 'node "$CLAUDE_PROJECT_DIR/.design-md-lint/check-file.mjs"';
const tmp = (t) => { const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rh-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

const run = (f, d, skill = SKILL) => spawnSync(process.execPath, [path.join(skill, 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/register-hook.sql', `current=${f}`, `out:=${path.join(d, '書く中身')}`, `result:=${path.join(d, 'r.json')}`], { encoding: 'utf8' });
const registered = (t, settings) => { const d = tmp(t); const f = path.join(d, 'settings.json'); fs.writeFileSync(f, JSON.stringify(settings)); const r = run(f, d); assert.equal(r.status, 0, r.stderr); return JSON.parse(draftOf(d)); };
const draftOf = (d) => fs.readFileSync(path.join(d, '書く中身', '.claude', 'settings.json'), 'utf8');

test('空の設定に PostToolUse の登録を追加する', { skip: AJV_SKIP }, (t) => {
  assert.deepEqual(registered(t, {}).hooks.PostToolUse, [{ matcher: MATCHER, hooks: [{ type: 'command', command: COMMAND }] }]);
});

test('ほかの設定と、ほかの hook を残す', { skip: AJV_SKIP }, (t) => {
  const base = { permissions: { allow: ['Bash(ls)'] }, hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'x' }] }], Stop: [] } };
  const r = registered(t, base);
  assert.deepEqual(r.permissions, base.permissions);
  assert.equal(r.hooks.PostToolUse.length, 2);
  assert.deepEqual(r.hooks.Stop, []);
});

test('settings.json がないときは、登録だけを持つ下書きを作る', { skip: AJV_SKIP }, (t) => {
  const d = tmp(t);
  const f = path.join(d, '.claude', 'settings.json');
  const r = run(f, d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(draftOf(d)).hooks.PostToolUse.length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, 'r.json'), 'utf8')), { 変更: true, パス: f });
  assert.equal(fs.existsSync(f), false);
});

test('同じ登録が既にあるときは、今の中身と 1 字も違わない下書きを作り、変更を false にする', { skip: AJV_SKIP }, (t) => {
  const d = tmp(t);
  const f = path.join(d, 'settings.json');
  const text = JSON.stringify({ model: 'x', hooks: { PostToolUse: [{ matcher: MATCHER, hooks: [{ type: 'command', command: COMMAND }] }] } });
  fs.writeFileSync(f, text);
  assert.equal(run(f, d).status, 0);
  assert.equal(draftOf(d), text);
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'r.json'), 'utf8')).変更, false);
});

test('登録のない settings.json があるときは、ほかの設定を残した下書きを作り、元のファイルを変えない', { skip: AJV_SKIP }, (t) => {
  const d = tmp(t);
  const f = path.join(d, 'settings.json');
  fs.writeFileSync(f, '{"model":"x"}');
  assert.equal(run(f, d).status, 0);
  assert.equal(JSON.parse(draftOf(d)).model, 'x');
  assert.equal(fs.readFileSync(f, 'utf8'), '{"model":"x"}');
});

test('settings.json が JSON でないときと、hooks.PostToolUse が配列でないとき、終了コード 1 と中止の 2 行で、下書きを作らない', { skip: AJV_SKIP }, (t) => {
  for (const text of ['{ 壊れた', '{"hooks":{"PostToolUse":{}}}']) {
    const d = tmp(t);
    const f = path.join(d, 'settings.json');
    fs.writeFileSync(f, text);
    const r = run(f, d);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
    assert.equal(fs.existsSync(path.join(d, '書く中身')), false);
  }
});

test('リンクを通ったパスで実行しても、引数がないときに終了コード 2 と 2 行で止まる', (t) => {
  const d = tmp(t);
  // スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になるので、スキルの置き場ごとリンクする
  fs.symlinkSync(path.join(SKILL, '..'), path.join(d, 'link'));
  const r = spawnSync(process.execPath, [path.join(d, 'link', path.basename(path.resolve(SKILL)), 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/register-hook.sql'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
});
