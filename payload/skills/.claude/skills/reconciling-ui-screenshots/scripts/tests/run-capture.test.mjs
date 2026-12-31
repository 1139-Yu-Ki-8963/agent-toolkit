#!/usr/bin/env node
// 目的: run-capture.mjs が、撮る写真の一覧と記録から job と撮った写真の一覧を作ること(部品のテスト)と、実際のブラウザで、時刻と乱数とアニメーションを持つ画面を 2 回開いても同じ写真になり、見た目を変えた版では写真が変わることを確かめる
// 引数: なし
// 読むもの: 環境変数 VRT_TEST_E2E_NODE_MODULES(e2e の道具を持つ node_modules のパス。ないときは、ブラウザのテストを飛ばす)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { E2E_SKIP, makeKit } from './make-kit.mjs';
import { buildJob, collect, pngSize } from '../見た目の差.mjs';
import { makePng, writeJson } from '../見た目の差.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = (script, args, env = {}) => spawnSync(process.execPath, [...(script.includes('shared/') ? [path.join(dir, script)] : [path.join(dir, '見た目の差.mjs'), script.replace(/\.mjs$/, '')]), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 600000 });

test('buildJob は、計画の写真を回の数だけ並べ、固定の値を持つ', () => {
  const plan = { repeats: 2, captures: [{ id: 'a-1280px-light', url: '/a', width: 1280, scheme: 'light', user: 'なし', masks: ['.t'] }] };
  const job = buildJob(plan, '/o');
  assert.deepEqual(job.captures.map((c) => [c.id, c.repeat]), [['a-1280px-light', 1], ['a-1280px-light', 2]]);
  assert.equal(job.fixedTime, '2026-01-15T00:00:00Z');
  assert.equal(job.maxHeight, 4000);
  assert.match(job.initScript, /Math\.random/);
});

test('collect は、記録のない写真と、隠す箇所が見つからない写真を failures に入れる', { skip: AJV_SKIP }, async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'collect-'));
  try {
    const png = await makePng(30, 20, [1, 2, 3]);
    const env = { browserVersion: '150', devicePixelRatio: 1, locale: 'ja-JP', timezone: 'Asia/Tokyo', platform: 'darwin' };
    fs.writeFileSync(path.join(tmp, 'a.1.png'), png);
    fs.writeFileSync(path.join(tmp, 'a.1.json'), JSON.stringify({ id: 'a', repeat: 1, ok: true, stable: true, truncated: false, environment: env, masksMissing: ['.x'] }));
    fs.writeFileSync(path.join(tmp, 'b.1.json'), JSON.stringify({ id: 'b', repeat: 1, ok: false, error: '開けない' }));
    const job = { captures: [{ id: 'a', repeat: 1 }, { id: 'b', repeat: 1 }, { id: 'c', repeat: 1 }] };
    const r = collect(job, tmp);
    assert.deepEqual(pngSize(png), { width: 30, height: 20 });
    assert.equal(r.shots.length, 1);
    assert.equal(r.shots[0].width, 30);
    assert.deepEqual(r.failures.map((f) => [f.id, f.message.slice(0, 8)]), [['a', '隠す箇所のセレク'], ['b', '開けない'], ['c', 'テストが結果を書']]);
    assert.equal(r.environment.browserVersion, '150');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('run-capture.mjs は、計画がなければ 2 で終わる', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-capture-none-'));
  try {
    const r = node('run-capture.mjs', ['--tmp', tmp]);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /plan\.json がない/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// 実際のブラウザで撮る。版 a で 2 回ずつ開いて撮った写真が同じになり、版 b でトップの写真が変わることを確かめる。
test('run-capture.mjs は、時刻と乱数とアニメーションを持つ画面を 2 回開いても同じ写真にし、見た目を変えた版では写真を変える', { skip: E2E_SKIP || AJV_SKIP, timeout: 900000 }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-capture-e2e-'));
  try {
    const repo = path.join(tmp, 'repo');
    makeKit(repo);
    const capture = (name, variant) => {
      const work = path.join(tmp, name);
      fs.mkdirSync(work);
      writeJson(path.join(work, 'confirmed-request.json'), { repo, screens: ['/', '/clock', '/tall'], mode: '基準を作る', widths: [800], schemes: ['light', 'dark'], user: 'なし' });
      let r = node('../../共通/scripts/shared/書き出す.mjs', ['決まり/撮影の計画.sql', `一時:=${work}`]);
      assert.equal(r.status, 0, r.stderr);
      r = node('run-capture.mjs', ['--tmp', work], { VRT_VARIANT: variant });
      assert.equal(r.status, 0, `${r.stderr}\n${r.stdout}`);
      return JSON.parse(fs.readFileSync(path.join(work, 'shots.json'), 'utf8'));
    };
    const a = capture('a', 'a');
    assert.deepEqual(a.failures, []);
    assert.equal(a.shots.length, 12, '3 画面 x 2 配色 x 2 回');
    assert.ok(a.shots.every((s) => s.stable), 'すべての写真が、連続して撮った 2 枚で同じになった');
    const sha = (shots, id, repeat) => shots.find((s) => s.id.startsWith(id) && s.id.includes('-light') && s.repeat === repeat).sha256;
    for (const id of ['root-', 'clock-', 'tall-']) assert.equal(sha(a.shots, id, 1), sha(a.shots, id, 2), `${id} は 2 回開いても同じ写真`);
    const tall = a.shots.find((s) => s.id.startsWith('tall-') && s.repeat === 1);
    assert.ok(tall.height > 800, `/tall は画面の高さをページの高さに広げた(${tall.height})`);
    const b = capture('b', 'b');
    assert.notEqual(sha(a.shots, 'root-', 1), sha(b.shots, 'root-', 1), '見た目を変えたトップは写真が変わる');
    assert.equal(sha(a.shots, 'clock-', 1), sha(b.shots, 'clock-', 1), '変えていない画面は写真が同じ');
    assert.ok(!fs.existsSync(path.join(repo, 'e2e', 'cases')), '一時のテストと cases/ を消した');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
