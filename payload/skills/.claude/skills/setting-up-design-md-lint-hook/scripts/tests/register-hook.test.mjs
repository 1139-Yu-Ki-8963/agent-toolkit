#!/usr/bin/env node
// 目的: register-hook.mjs が、登録を追加し、同じ登録が既にあるときは書かず、ほかの設定を残すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/register-hook.mjs
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { addRegistration, COMMAND, MATCHER } from '../register-hook.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'register-hook.mjs');
const tmp = (t) => { const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rh-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('空の設定に PostToolUse の登録を追加する', () => {
  const r = addRegistration({});
  assert.equal(r.changed, true);
  assert.deepEqual(r.settings.hooks.PostToolUse, [{ matcher: MATCHER, hooks: [{ type: 'command', command: COMMAND }] }]);
});

test('ほかの設定と、ほかの hook を残す', () => {
  const base = { permissions: { allow: ['Bash(ls)'] }, hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'x' }] }], Stop: [] } };
  const r = addRegistration(base);
  assert.deepEqual(r.settings.permissions, base.permissions);
  assert.equal(r.settings.hooks.PostToolUse.length, 2);
  assert.deepEqual(r.settings.hooks.Stop, []);
});

test('同じ登録が既にあるときは変更なしで、ファイルを書かない', { skip: AJV_SKIP }, (t) => {
  const d = tmp(t);
  const f = path.join(d, '.claude', 'settings.json');
  assert.equal(JSON.parse(spawnSync(process.execPath, [SCRIPT, f], { encoding: 'utf8' }).stdout).変更, true);
  const before = fs.statSync(f).mtimeMs;
  const r2 = spawnSync(process.execPath, [SCRIPT, f], { encoding: 'utf8' });
  assert.equal(JSON.parse(r2.stdout).変更, false);
  assert.equal(fs.statSync(f).mtimeMs, before);
});

test('settings.json が JSON でないとき、終了コード 1 で書かない', { skip: AJV_SKIP }, (t) => {
  const d = tmp(t);
  const f = path.join(d, 'settings.json');
  fs.writeFileSync(f, '{ 壊れた');
  const r = spawnSync(process.execPath, [SCRIPT, f], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(fs.readFileSync(f, 'utf8'), '{ 壊れた');
});
