#!/usr/bin/env node
// 目的: compare-shots.mjs が、小さな PNG で、同じ、差あり(差の画像と箱つき)、大きさが違う、基準なし、環境が違う、安定しない、撮れないの 7 つの状態を決め、結果の終了コードを返すかを確かめる
// 引数: なし
// 読むもの: なし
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
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import { compareAll, nextStep } from '../見た目の差.mjs';
import { identityOf, makePng, screenId, sha256, writeJson } from '../見た目の差.mjs';
import { fullManifest } from './fixtures.mjs';
import { pngSize } from '../見た目の差.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '見た目の差.mjs');
const ENV = { platform: 'darwin', browserVersion: '150.0.1', devicePixelRatio: 1, locale: 'ja-JP', timezone: 'Asia/Tokyo' };
const GRAY = [200, 200, 200];

// 一時フォルダに、基準の画像と、撮った写真と、計画と、写真の一覧を作る。
async function setup(tmp) {
  const e2e = path.join(tmp, 'app', 'e2e');
  const shots = path.join(tmp, 'shots');
  fs.mkdirSync(shots, { recursive: true });
  const captures = [];
  const list = [];
  const failures = [];
  const add = async ({ url, base, cur, cur2, hasBaseline = true, stable = true, fail, envBase = ENV, approvedSha }) => {
    const id = `${screenId(url)}-200px-light`;
    const identity = identityOf(url, 200, 'light');
    const screen = screenId(url);
    const baselineFile = `screens/${screen}/vrt/200px-light.png`;
    if (base) { fs.mkdirSync(path.join(e2e, 'screens', screen, 'vrt'), { recursive: true }); fs.writeFileSync(path.join(e2e, baselineFile), base); }
    const approved = base ? [{ identity, width: 200, scheme: 'light', file: baselineFile, sha256: approvedSha || sha256(base), imageWidth: pngSize(base).width, imageHeight: pngSize(base).height }] : [];
    writeJson(path.join(e2e, 'screens', screen, 'vrt', '基準.json'), fullManifest(url, envBase, approved));
    captures.push({ id, identity, screen, url, width: 200, scheme: 'light', user: 'なし', baselineFile, hasBaseline, masks: [] });
    if (fail) { failures.push({ id, repeat: 1, message: fail }); return; }
    for (const [n, buf] of [cur, cur2].filter(Boolean).entries()) {
      fs.writeFileSync(path.join(shots, `${id}.${n + 1}.png`), buf);
      const size = pngSize(buf);
      list.push({ id, repeat: n + 1, file: `${id}.${n + 1}.png`, width: size.width, height: size.height, sha256: sha256(buf), stable, truncated: false });
    }
  };
  return { e2e, shots, captures, list, failures, add };
}

test('compareAll は、8 つの状態を決め、差のある写真に差の画像と箱を持たせる', async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'compare-shots-'));
  try {
    const s = await setup(tmp);
    const flat = await makePng(200, 80, GRAY);
    const withBlock = await makePng(200, 80, GRAY, [{ x: 10, y: 20, width: 30, height: 10, color: [0, 0, 0] }]);
    await s.add({ url: '/same', base: flat, cur: flat });
    await s.add({ url: '/diff', base: flat, cur: withBlock });
    await s.add({ url: '/size', base: flat, cur: await makePng(200, 90, GRAY) });
    await s.add({ url: '/none', cur: flat, hasBaseline: false });
    await s.add({ url: '/env', base: flat, cur: flat, envBase: { ...ENV, browserVersion: '149.0.0' } });
    await s.add({ url: '/unstable', base: flat, cur: flat, stable: false });
    await s.add({ url: '/twice', base: flat, cur: flat, cur2: withBlock });
    await s.add({ url: '/fail', base: flat, fail: 'ページを開けなかった' });
    await s.add({ url: '/swapped', base: flat, cur: flat, approvedSha: sha256('承認のときの別の画像') });
    const plan = { mode: '比べる', e2eDir: s.e2e, repeats: 1, captures: s.captures };
    const { result, images } = await compareAll(plan, { environment: ENV, shots: s.list, failures: s.failures }, tmp);
    const by = Object.fromEntries(result.items.map((i) => [i.url, i]));
    assert.equal(by['/same'].status, '同じ');
    assert.equal(by['/diff'].status, '差あり');
    assert.equal(by['/diff'].diffPixels, 300);
    assert.deepEqual(by['/diff'].box, { x: 10, y: 20, width: 30, height: 10 });
    assert.match(by['/diff'].diffFile, /^差の画像\//);
    assert.equal(by['/size'].status, '大きさが違う');
    assert.equal(by['/none'].status, '基準なし');
    assert.equal(by['/env'].status, '環境が違う');
    assert.match(by['/env'].note, /browserVersion/);
    assert.equal(by['/unstable'].status, '安定しない');
    assert.equal(by['/twice'].status, '安定しない');
    assert.match(by['/twice'].note, /2 回開いて撮った写真が違う/);
    assert.equal(by['/fail'].status, '撮れない');
    assert.equal(by['/swapped'].status, '基準が承認と違う');
    assert.deepEqual(result.summary, { total: 9, same: 1, diff: 2, other: 6 });
    assert.deepEqual(result.items.map((i) => i.number), ['R001', 'R002', 'R003', 'R004', 'R005', 'R006', 'R007', 'R008', 'R009']);
    assert.equal(new Set(result.items.map((i) => i.identity)).size, 9, '識別は件ごとに違う');
    assert.ok(images.some((i) => i.file === by['/diff'].diffFile && Buffer.isBuffer(i.data)));
    // 基準を作るときは、環境の違いを見ずに、基準の画像と比べる。
    const mk = await compareAll({ ...plan, mode: '基準を作り直す' }, { environment: ENV, shots: s.list, failures: s.failures }, tmp);
    assert.equal(mk.result.items.find((i) => i.url === '/env').status, '同じ');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('nextStep は、動作と安定しない写真の有無で次の手順を決める', () => {
  const items = (...s) => ({ items: s.map((status) => ({ status })) });
  assert.equal(nextStep('比べる', items('安定しない')), '報告を書く');
  assert.equal(nextStep('基準を作る', items('同じ', '安定しない')), '隠す箇所を決める');
  assert.equal(nextStep('基準を作り直す', items('基準なし', '差あり')), '書く一覧を決める');
});

test('環境の違いは、ブラウザの版の主版と描画の値だけを比べる', () => {
  // 決まりが、基準を作った環境と今の環境の違う値の名前を、説明に並べる。違いがないときは、次に画素を比べる
  const rules = fileURLToPath(new URL('../決まり/写真の状態.sql', import.meta.url));
  const envDiff = (a, b) => {
    const 事実 = { 失敗: [], 枚数: 1, 安定: true, 切れた: false, 基準: { ある: true, 比べる動作: true, sha256: 'x' }, 記録: { 環境: a, 今の環境: b, 承認: null } };
    const decided = judgeSync({ rules, inputs: { 事実: { 中身: 事実 } } }).出す物.決定;
    return decided.状態 === '環境が違う' ? /基準を作った環境と、(.*) が違う/.exec(decided.説明)[1].split('、') : [];
  };
  assert.deepEqual(envDiff(ENV, { ...ENV, browserVersion: '150.9.9' }), []);
  assert.deepEqual(envDiff(ENV, { ...ENV, browserVersion: '151.0.0', locale: 'en-US' }), ['browserVersion', 'locale']);
});


test('compare-shots.mjs は、すべて同じなら 0、違う写真があれば 1、計画がなければ 2 で終わる', { skip: AJV_SKIP }, async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'compare-shots-cli-'));
  try {
    const run = () => spawnSync(process.execPath, [script, 'compare-shots', '--tmp', tmp], { encoding: 'utf8' });
    assert.equal(run().status, 2);
    const s = await setup(tmp);
    const flat = await makePng(200, 80, GRAY);
    await s.add({ url: '/same', base: flat, cur: flat });
    writeJson(path.join(tmp, 'plan.json'), { mode: '比べる', e2eDir: s.e2e, repeats: 1, captures: s.captures });
    writeJson(path.join(tmp, 'shots.json'), { environment: ENV, shots: s.list, failures: s.failures });
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(tmp, 'result', '結果.json')));
    await s.add({ url: '/diff', base: flat, cur: await makePng(200, 80, GRAY, [{ x: 0, y: 0, width: 5, height: 5, color: [0, 0, 0] }]) });
    writeJson(path.join(tmp, 'plan.json'), { mode: '比べる', e2eDir: s.e2e, repeats: 1, captures: s.captures });
    writeJson(path.join(tmp, 'shots.json'), { environment: ENV, shots: s.list, failures: s.failures });
    const r2 = run();
    assert.equal(r2.status, 1, r2.stderr);
    assert.match(r2.stdout, /差あり: 1 件/);
    assert.match(r2.stdout, /次の手順: 報告を書く/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
