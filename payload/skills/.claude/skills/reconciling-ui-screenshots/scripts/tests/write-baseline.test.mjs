#!/usr/bin/env node
// 目的: 決まり/基準の一覧.sql と 決まり/基準を書く.sql が、書く一覧を決め、承認の答えと識別が合うときだけ基準の画像と基準の記録(番号、隠す箇所、承認の記録)を書き、既にある基準を作るときと環境が違うときと根拠のない隠す箇所のときに書かないかを確かめる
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
import { captureId, identityOf, makePng, screenId, sha256, writeJson } from '../見た目の差.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV = { platform: 'darwin', browserVersion: '150.0.1', devicePixelRatio: 1, locale: 'ja-JP', timezone: 'Asia/Tokyo' };
const node = (script, args) => spawnSync(process.execPath, [...(script.includes('shared/') ? [path.join(dir, script)] : [path.join(dir, '見た目の差.mjs'), script.replace(/\.mjs$/, '')]), ...args], { encoding: 'utf8' });
const baseline = (rules, ...args) => node('../../共通/scripts/shared/書き出す.mjs', [rules, ...args]);

// 2 画面 x 幅 2 つの計画と、2 回ずつ撮った同じ写真を作り、比べた結果まで書く。
async function setup(tmp, { mode = '基準を作る', masks = [], hasBaseline = false, environment = ENV, widths = [300, 200] } = {}) {
  const e2e = path.join(tmp, 'app', 'e2e');
  const work = path.join(tmp, 'work');
  fs.mkdirSync(path.join(work, 'shots'), { recursive: true });
  const captures = [];
  const shots = [];
  for (const url of ['/a', '/b']) {
    for (const width of widths) {
      const id = captureId(url, width, 'light');
      const png = await makePng(width, 40, url === '/a' ? [10, 20, 30] : [200, 100, 50]);
      captures.push({ id, identity: identityOf(url, width, 'light'), screen: screenId(url), url, width, scheme: 'light', user: 'なし', baselineFile: `screens/${screenId(url)}/vrt/${width}px-light.png`, hasBaseline, masks: url === '/a' ? masks : [] });
      for (const repeat of [1, 2]) {
        fs.writeFileSync(path.join(work, 'shots', `${id}.${repeat}.png`), png);
        shots.push({ id, repeat, file: `${id}.${repeat}.png`, width, height: 40, sha256: sha256(png), stable: true, truncated: false });
      }
    }
  }
  writeJson(path.join(work, 'plan.json'), { mode, e2eDir: e2e, repeats: 2, captures });
  writeJson(path.join(work, 'shots.json'), { environment, shots, failures: [] });
  const r = node('compare-shots.mjs', ['--tmp', work]);
  assert.ok([0, 1].includes(r.status), r.stderr);
  return { e2e, work };
}

test('写真の集まりの識別は、計画の並びによらず同じで、写真が 1 つ変わると違う', { skip: AJV_SKIP }, async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-baseline-id-'));
  try {
    const { work } = await setup(tmp);
    const id = () => { const r = baseline('決まり/基準の一覧.sql', `一時:=${work}`); assert.equal(r.status, 0, r.stderr); return JSON.parse(fs.readFileSync(path.join(work, 'baseline-set.json'), 'utf8')).setId; };
    const first = id();
    const plan = JSON.parse(fs.readFileSync(path.join(work, 'plan.json'), 'utf8'));
    plan.captures.reverse();
    writeJson(path.join(work, 'plan.json'), plan);
    assert.equal(id(), first);
    fs.writeFileSync(path.join(work, 'result', '今の写真', fs.readdirSync(path.join(work, 'result', '今の写真'))[0]), await makePng(300, 40, [0, 0, 0]));
    assert.notEqual(id(), first);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('基準の書き込みは、承認の答えと識別が合うときだけ基準を書き、番号と承認の記録を持たせる', { skip: AJV_SKIP }, async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-baseline-'));
  try {
    const { e2e, work } = await setup(tmp);
    const answer = (text) => { const f = path.join(tmp, 'answer.txt'); fs.writeFileSync(f, text); return f; };
    let r = baseline('決まり/基準の一覧.sql', `一時:=${work}`);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /書く基準の画像: 4 枚\(新規 4、変更 0、同じ 0\)/);
    const set = JSON.parse(fs.readFileSync(path.join(work, 'baseline-set.json'), 'utf8'));
    assert.match(r.stdout, new RegExp(set.setId));
    r = baseline('決まり/基準を書く.sql', `一時:=${work}`, `答え:=${answer('やめる')}`);
    assert.equal(r.status, 3, '答えが違うとき');
    assert.ok(!fs.existsSync(path.join(e2e, 'screens')), '答えが違うときは何も書かない');
    r = baseline('決まり/基準を書く.sql', `一時:=${work}`, `答え:=${answer('書く\n')}`);
    assert.equal(r.status, 0, r.stderr);
    const a = screenId('/a');
    const m = JSON.parse(fs.readFileSync(path.join(e2e, 'screens', a, 'vrt', '基準.json'), 'utf8'));
    assert.deepEqual(m.items.map((i) => i.number), ['V001', 'V002']);
    assert.deepEqual(m.approvals, [{ identity: set.setId, number: 'A001', action: '作る', answer: '書く' }]);
    assert.ok(fs.existsSync(path.join(e2e, `screens/${a}/vrt/300px-light.png`)));
    // 同じ写真でもう一度書くと、変更がない。
    r = baseline('決まり/基準を書く.sql', `一時:=${work}`, `答え:=${answer('書く')}`);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!/書いた:/.test(r.stdout), r.stdout);
    assert.equal(JSON.parse(fs.readFileSync(path.join(e2e, 'screens', a, 'vrt', '基準.json'), 'utf8')).approvals.length, 1, '承認の記録は、同じ識別を 2 回追記しない');
    // 承認のあとに写真が変わったときは、書かない。
    fs.writeFileSync(path.join(work, 'result', '今の写真', fs.readdirSync(path.join(work, 'result', '今の写真'))[0]), await makePng(300, 40, [0, 0, 0]));
    r = baseline('決まり/基準を書く.sql', `一時:=${work}`, `答え:=${answer('書く')}`);
    assert.equal(r.status, 4);
    assert.match(r.stderr, /識別が、今の写真の集まりの識別と違う/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('基準の書き込みは、既にある基準を作るときと、安定しない写真があるときに、書く一覧を決めずに 1 で終わる', { skip: AJV_SKIP }, async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-baseline-ng-'));
  try {
    const { work } = await setup(tmp, { hasBaseline: true });
    const r = baseline('決まり/基準の一覧.sql', `一時:=${work}`);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /基準の画像が既にある/);
    const shotsFile = path.join(work, 'shots.json');
    const shots = JSON.parse(fs.readFileSync(shotsFile, 'utf8'));
    shots.shots[0].stable = false;
    fs.writeFileSync(shotsFile, JSON.stringify(shots));
    const plan = JSON.parse(fs.readFileSync(path.join(work, 'plan.json'), 'utf8'));
    plan.captures.forEach((c) => { c.hasBaseline = false; });
    writeJson(path.join(work, 'plan.json'), plan);
    assert.ok([0, 1].includes(node('compare-shots.mjs', ['--tmp', work]).status));
    const r2 = baseline('決まり/基準の一覧.sql', `一時:=${work}`);
    assert.equal(r2.status, 1);
    assert.match(r2.stderr, /状態が「安定しない」/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('基準の書き込みは、隠す箇所の根拠がないとき 1、根拠があるとき記録に入れ、環境が違う基準が残るとき 1 で終わる', { skip: AJV_SKIP }, async () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-baseline-mask-'));
  try {
    const { e2e, work } = await setup(tmp, { masks: ['.clock'] });
    const answer = path.join(tmp, 'answer.txt');
    fs.writeFileSync(answer, '書く');
    assert.equal(baseline('決まり/基準の一覧.sql', `一時:=${work}`).status, 0);
    let r = baseline('決まり/基準を書く.sql', `一時:=${work}`, `答え:=${answer}`);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /隠す箇所 \.clock に、根拠/);
    writeJson(path.join(work, 'masks.json'), { answers: [{ url: '/a', answer: 'はい' }], masks: [{ url: '/a', selector: '.clock', file: 'src/a.html', line: 3, quote: 'new Date()' }] });
    r = baseline('決まり/基準を書く.sql', `一時:=${work}`, `答え:=${answer}`);
    assert.equal(r.status, 0, r.stderr);
    const m = JSON.parse(fs.readFileSync(path.join(e2e, 'screens', screenId('/a'), 'vrt', '基準.json'), 'utf8'));
    assert.deepEqual(m.masks, [{ identity: sha256('/a\n.clock'), number: 'M001', selector: '.clock', file: 'src/a.html', line: 3, quote: 'new Date()' }]);
    // 環境が違う実行で、幅 300 だけを作り直すと、幅 200 の基準が古い環境のまま残るので書かない。
    const second = path.join(tmp, 'second');
    fs.mkdirSync(second);
    const { work: work2 } = await setup(second, { mode: '基準を作り直す', hasBaseline: true, environment: { ...ENV, browserVersion: '151.0.0' }, widths: [300] });
    // 第 2 の e2e/ は別の場所なので、第 1 の e2e/ を指すように計画を書き直す。
    const plan2 = JSON.parse(fs.readFileSync(path.join(work2, 'plan.json'), 'utf8'));
    plan2.e2eDir = e2e;
    writeJson(path.join(work2, 'plan.json'), plan2);
    assert.ok([0, 1].includes(node('compare-shots.mjs', ['--tmp', work2]).status));
    assert.equal(baseline('決まり/基準の一覧.sql', `一時:=${work2}`).status, 0);
    r = baseline('決まり/基準を書く.sql', `一時:=${work2}`, `答え:=${answer}`);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /環境が違う/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
