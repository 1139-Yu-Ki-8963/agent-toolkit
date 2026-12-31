#!/usr/bin/env node
// 目的: decide-e2e-install.mjs が、入れ済み、PATH の上のコマンドの share の node_modules へのリンク、候補の node_modules へのリンク、npm install、npm ci を見分け、npm で入れるものの有無で終了コード 0 と 5 を返し、形に合わない JSON で 1 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の decide-e2e-install.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decide-e2e-install.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decide-e2e-install-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const PKG = { devDependencies: { e2e: '0.26.1', '@e2e-dev/web': '0.17.2' } };
const mods = (nm, v = '0.26.1') => {
  for (const [n, ver] of [['e2e', v], ['@e2e-dev/web', '0.17.2']]) { fs.mkdirSync(path.join(nm, n), { recursive: true }); fs.writeFileSync(path.join(nm, n, 'package.json'), JSON.stringify({ version: ver })); }
};
let k = 0;
const setup = (plan) => {
  const base = path.join(tmp, `c${k++}`); const e2e = path.join(base, 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  fs.writeFileSync(path.join(e2e, 'package.json'), JSON.stringify(PKG));
  const file = path.join(base, 'plan.json'); fs.writeFileSync(file, JSON.stringify(plan));
  return { base, e2e, file };
};
const run = (file, e2e, env = {}) => spawnSync(process.execPath, [script, file, e2e], { encoding: 'utf8', env: { ...process.env, NODE_PATH: '', PATH: path.join(tmp, 'empty'), E2E_VOLATILE_DIRS: path.join(tmp, 'volatile'), ...env } });

test('e2e のフォルダの node_modules が同じ版なら入れ済みで、依存も入れないときは 5', { skip: AJV_SKIP }, () => {
  const { e2e, file } = setup({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [] });
  mods(path.join(e2e, 'node_modules'));
  const r = run(file, e2e);
  assert.equal(r.status, 5, r.stderr); assert.equal(JSON.parse(r.stdout)['e2e の入れ方'], '入れ済み');
});

test('PATH の上の e2e のコマンドの ../share/e2e/node_modules をリンク先にする', { skip: AJV_SKIP }, () => {
  const { base, e2e, file } = setup({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [] });
  const bin = path.join(base, 'pfx', 'bin'); fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(path.join(bin, 'e2e'), '#!/bin/sh\n');
  mods(path.join(base, 'pfx', 'share', 'e2e', 'node_modules'));
  const r = run(file, e2e, { PATH: bin });
  assert.equal(r.status, 5, r.stderr);
  const out = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(out['e2e の入れ方'], 'リンク'); assert.equal(out['リンク先の node_modules'], path.join(base, 'pfx', 'share', 'e2e', 'node_modules'));
});

test('候補の node_modules を見て、版が違えば npm install、lock があれば npm ci とし、依存を入れるときは 0', { skip: AJV_SKIP }, () => {
  let s = setup({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [] });
  const cand = path.join(s.base, 'nm'); mods(cand);
  fs.writeFileSync(s.file, JSON.stringify({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [cand] }));
  assert.equal(JSON.parse(run(s.file, s.e2e).stdout)['リンク先の node_modules'], cand);
  s = setup({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [] });
  mods(path.join(s.base, 'old'), '0.20.0');
  fs.writeFileSync(s.file, JSON.stringify({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [path.join(s.base, 'old')] }));
  let r = run(s.file, s.e2e);
  assert.equal(r.status, 0); assert.equal(JSON.parse(r.stdout)['e2e の入れ方'], 'npm install');
  fs.writeFileSync(path.join(s.e2e, 'package-lock.json'), '{}');
  fs.writeFileSync(s.file, JSON.stringify({ 'アプリの依存の入れ方': 'npm ci', '候補の node_modules': [] }));
  r = run(s.file, s.e2e);
  assert.equal(r.status, 0); assert.equal(JSON.parse(r.stdout)['e2e の入れ方'], 'npm ci');
});

test('一時フォルダの下の node_modules はリンク先にも入れ済みにもしない', { skip: AJV_SKIP }, () => {
  const s = setup({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [] });
  const vol = path.join(tmp, 'volatile', `v${k}`); mods(vol);
  const durableLink = path.join(s.base, 'durable-link'); fs.symlinkSync(vol, durableLink, 'junction');
  for (const cand of [vol, durableLink]) {
    fs.writeFileSync(s.file, JSON.stringify({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [cand] }));
    assert.equal(JSON.parse(run(s.file, s.e2e).stdout)['e2e の入れ方'], 'npm install', cand);
  }
  fs.symlinkSync(vol, path.join(s.e2e, 'node_modules'), 'junction');
  fs.writeFileSync(s.file, JSON.stringify({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [] }));
  assert.equal(JSON.parse(run(s.file, s.e2e).stdout)['e2e の入れ方'], 'npm install');
});

test('リンクにするために実体の node_modules を消すときは、消すフォルダを出して 0', { skip: AJV_SKIP }, () => {
  const s = setup({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [] });
  const own = path.join(s.e2e, 'node_modules'); mods(own, '0.20.0');
  const cand = path.join(s.base, 'nm'); mods(cand);
  fs.writeFileSync(s.file, JSON.stringify({ 'アプリの依存の入れ方': '入れない', '候補の node_modules': [cand] }));
  const r = run(s.file, s.e2e);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['e2e の入れ方'], 'リンク'); assert.equal(out['消す node_modules'], own);
  assert.ok(fs.existsSync(own), '決める step は、消さない');
});

test('形に合わない JSON は 1、読めない JSON と引数の誤りは 2', () => {
  const s = setup({ 'アプリの依存の入れ方': '決まらない', '候補の node_modules': [] });
  assert.equal(run(s.file, s.e2e).status, 1);
  const r = run(path.join(tmp, 'ない.json'), s.e2e);
  // 終了コード 2 で、理由の行が出ることを確かめるため
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: /m);
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
