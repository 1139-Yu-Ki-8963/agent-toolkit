#!/usr/bin/env node
// 目的: run-axe.mjs が、違反を持つ見本の HTML を chromium で開いて axe-core を実行し、違反と要確認を raw.json に書き、開けない画面があるときは終了コード 1、tmp がないときは 2 になるかを確かめる
// 引数: なし
// 読むもの: ./violations-sample/index.html、../../.tools/node_modules の playwright と chromium
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const decide = path.join(here, '..', 'decide-inputs.mjs');
const runAxe = path.join(here, '..', 'run-axe.mjs');

// ブラウザを起動できるかを先に確かめ、できないときは理由を付けて飛ばす(道具がない環境と、サンドボックスがブラウザを止める環境のため)
const probe = spawnSync(process.execPath, ['-e', `const {chromium}=require(${JSON.stringify(path.join(skill, '.tools', 'node_modules', 'playwright'))});chromium.launch().then(b=>b.close()).then(()=>process.exit(0),()=>process.exit(1))`], { encoding: 'utf8', timeout: 60000 });
const SKIP = probe.status === 0 ? false : 'ブラウザを起動できない(道具(.tools/)がないか、サンドボックスがブラウザを止めている)';

function prepare(tmp, urls) {
  const args = ['--tmp', tmp, '--out', path.join(tmp, 'out')];
  for (const u of urls) args.push('--url', u);
  const r = spawnSync(process.execPath, [decide, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

test('違反を持つ見本の画面で、違反と要確認を raw.json に書く', { skip: SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-axe-'));
  try {
    prepare(tmp, [pathToFileURL(path.join(here, 'violations-sample', 'index.html')).href]);
    const r = spawnSync(process.execPath, [runAxe, '--tmp', tmp], { encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 0, r.stderr);
    const raw = JSON.parse(fs.readFileSync(path.join(tmp, 'raw.json'), 'utf8'));
    const s = raw.screens[0];
    assert.equal(s.opened, true);
    const ids = s.violations.map((v) => v.id);
    for (const id of ['image-alt', 'button-name', 'label', 'html-has-lang', 'document-title', 'color-contrast']) assert.ok(ids.includes(id), `${id} が違反にない: ${ids}`);
    assert.ok(s.incomplete.some((v) => v.id === 'color-contrast'), '背景が画像の文字が要確認にない');
    assert.equal(s.ranRules, 64);
    assert.match(s.violations[0].help, /[ぁ-ん]/, '日本語の文言になっていない');
    assert.match(raw.axeVersion, /^4\./);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('開けない画面があるときは、終了コード 1 で、理由を raw.json に書き、開けた画面は検査する', { skip: SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-axe-bad-'));
  try {
    prepare(tmp, [pathToFileURL(path.join(here, 'violations-sample', 'index.html')).href, pathToFileURL(path.join(here, 'violations-sample', 'ない.html')).href]);
    const r = spawnSync(process.execPath, [runAxe, '--tmp', tmp], { encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /S2 .*開けなかった/);
    const raw = JSON.parse(fs.readFileSync(path.join(tmp, 'raw.json'), 'utf8'));
    assert.deepEqual(raw.screens.map((s) => s.opened), [true, false]);
    assert.ok(raw.screens[1].reason);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('--tmp がないときと、inputs.json がないときは、終了コード 2 と「理由: 」で止まる', () => {
  const a = spawnSync(process.execPath, [runAxe], { encoding: 'utf8' });
  assert.equal(a.status, 2);
  assert.match(a.stderr, /ユーザーが次にすること: /);
  const b = spawnSync(process.execPath, [runAxe, '--tmp', path.join(os.tmpdir(), 'axe-core-ない')], { encoding: 'utf8' });
  assert.equal(b.status, 2);
  assert.match(b.stderr, /理由: /);
});
