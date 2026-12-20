#!/usr/bin/env node
// 目的: plan-captures.mjs が、e2e/ の準備と確定した依頼から、画面と幅と配色の組ごとの撮影の計画を書き、利用者の名前が一覧にないとき 1、e2e/ の準備がないとき 2 で終わるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { buildPlan, kitScreens } from '../plan-captures.mjs';
import { identityOf, screenId } from '../vrt-lib.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plan-captures.mjs');
const run = (tmp) => spawnSync(process.execPath, [script, '--tmp', tmp], { encoding: 'utf8' });
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

// 見本の e2e/ の準備を作る。users が null のときは lib/users.mjs を作らない。
function makeKit(repo, users, screens) {
  const e2e = path.join(repo, 'e2e');
  for (const f of ['e2e.config.ts', 'lib/run-e2e.mjs', 'node_modules/e2e/package.json', 'node_modules/@e2e-dev/web/package.json']) put(path.join(e2e, f), '{}');
  put(path.join(e2e, 'info', '準備情報.json'), JSON.stringify({ categories: { 画面: { screens: screens.map((url) => ({ url })) } } }));
  if (users) put(path.join(e2e, 'lib', 'users.mjs'), `export const loginUsers = ${JSON.stringify(users.map((name) => ({ name, role: 'x' })))};\n`);
  return e2e;
}

test('buildPlan は、画面と幅と配色の組ごとに撮る写真を 1 件ずつ持ち、基準の有無と隠す箇所を入れる', () => {
  const manifests = { [screenId('/a')]: { items: [{ identity: identityOf('/a', 1280, 'light') }], masks: [{ selector: '.clock' }] } };
  const plan = buildPlan({ confirmed: { mode: '基準を作る', widths: [1280, 375], schemes: ['light', 'dark'] }, e2eDir: '/x/e2e', screens: ['/a', '/b'], user: 'なし', manifests, extraMasks: { '/b': ['.rand'] } });
  assert.equal(plan.repeats, 2);
  assert.equal(plan.captures.length, 8);
  const a = plan.captures.find((c) => c.url === '/a' && c.width === 1280 && c.scheme === 'light');
  assert.equal(a.hasBaseline, true);
  assert.deepEqual(a.masks, ['.clock']);
  assert.equal(plan.captures.find((c) => c.url === '/a' && c.width === 375).hasBaseline, false);
  assert.deepEqual(plan.captures.find((c) => c.url === '/b').masks, ['.rand']);
  assert.equal(buildPlan({ confirmed: { mode: '比べる', widths: [1280], schemes: ['light'] }, e2eDir: '/x', screens: ['/a'], user: 'なし', manifests: {}, extraMasks: {} }).repeats, 1);
});

test('kitScreens は、値の入る区切りを持つ url を除く', () => {
  const info = { categories: { 画面: { screens: [{ url: '/a' }, { url: '/b/:id' }, { url: '/a' }, { url: 'x' }] } } };
  assert.deepEqual(kitScreens(info), ['/a']);
  assert.deepEqual(kitScreens({}), []);
});

test('plan-captures.mjs は、計画を書いて 0、利用者の名前が一覧にないとき 1、準備がないときと画面が決まらないとき 2 で終わる', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'plan-captures-'));
  try {
    const repo = path.join(tmp, 'app');
    const work = path.join(tmp, 'work');
    fs.mkdirSync(work);
    const confirm = (o) => fs.writeFileSync(path.join(work, 'confirmed-request.json'), JSON.stringify({ repo, screens: ['/orders'], mode: '比べる', widths: [1280], schemes: ['light'], user: '既定', ...o }));
    confirm({});
    assert.equal(run(work).status, 2, 'e2e/ がないとき');
    const e2e = makeKit(repo, ['店員', '店長'], []);
    let r = run(work);
    assert.equal(r.status, 0, r.stderr);
    const plan = JSON.parse(fs.readFileSync(path.join(work, 'plan.json'), 'utf8'));
    assert.equal(plan.captures.length, 1);
    assert.equal(plan.captures[0].user, '店員');
    assert.equal(plan.captures[0].baselineFile, `screens/${screenId('/orders')}/vrt/1280px-light.png`);
    confirm({ user: '管理者' });
    r = run(work);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /外れ: user: 「管理者」/);
    confirm({ screens: [] });
    assert.equal(run(work).status, 2, '画面の一覧が空のとき');
    fs.unlinkSync(path.join(e2e, 'lib', 'users.mjs'));
    confirm({ screens: ['/x'] });
    r = run(work);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(fs.readFileSync(path.join(work, 'plan.json'), 'utf8')).captures[0].user, 'なし');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
