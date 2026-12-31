#!/usr/bin/env node
// 目的: build-result.mjs が、保存した生の結果の見本から、違反と要確認を別の kind と番号で持つ SARIF 形の結果を、同じ入力から同じ中身で作るかと、形に外れた生の結果を止めるかを確かめる
// 引数: なし
// 読むもの: ./raw-sample/raw-sample.json、../build-result.mjs、../decide-inputs.mjs、../確かめる.mjs の形、../../references/ の検査の入力、axe-core の生の結果、アクセシビリティの検査結果の .schema.json。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build, fingerprintFile, successCriteria, targetText } from '../build-result.mjs';
import { decide } from '../decide-inputs.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw-sample', 'raw-sample.json'), 'utf8'));
const inputs = { ...decide({ url: ['http://localhost:3000/orders'], out: 'out' }), 一時フォルダ: 'tmp' };

test('達成基準は、wcag412 を 4.1.2、wcag1410 を 1.4.10 に直し、版と等級のタグを除く', () => {
  assert.deepEqual(successCriteria(['wcag2a', 'wcag412', 'wcag1410', 'wcag21aa', 'best-practice']), ['4.1.2', '1.4.10']);
});

test('http(s) の画面の指紋の「ファイル」は、ポートを除いたパスと問い合わせになり、file:// はそのまま使う', () => {
  assert.equal(fingerprintFile('http://localhost:3000/orders?x=1#top'), '/orders?x=1');
  assert.equal(fingerprintFile('file:///tmp/a.html'), 'file:///tmp/a.html');
});

test('iframe をまたぐ対象は、 >> でつなぐ', () => {
  assert.equal(targetText([['iframe', '#a'], 'button']), 'iframe >> #a >> button');
});

test('見本から、違反 6 件と要確認 1 件と開けなかった画面 1 件を持ち、違反は V001 から、要確認は R001 から並ぶ', () => {
  const run = build(inputs, raw).runs[0];
  assert.deepEqual(run.properties.件数, { 違反: 6, 要確認: 1, 開けなかった画面: 1 });
  assert.deepEqual(run.results.map((r) => r.properties.number), ['V001', 'V002', 'V003', 'V004', 'V005', 'V006', 'R001']);
  assert.deepEqual(run.results.map((r) => r.kind), ['fail', 'fail', 'fail', 'fail', 'fail', 'fail', 'review']);
  assert.equal(run.results[0].level, 'error');
  assert.equal(run.results.at(-1).level, 'none');
  assert.equal(run.properties.画面[1].開けた, false);
  assert.equal(run.properties.画面[1].理由, 'HTTP 404');
});

test('同じ入力から、同じ中身の結果と、同じ指紋を作る。同じ要素を 2 つの規則が指すときは、指紋が同じで識別が違う', () => {
  const a = JSON.stringify(build(inputs, raw));
  const b = JSON.stringify(build(inputs, JSON.parse(JSON.stringify(raw))));
  assert.equal(a, b);
  const { results, tool } = build(inputs, raw).runs[0];
  const same = results.filter((r) => ['document-title', 'html-has-lang'].includes(r.ruleId));
  assert.equal(new Set(same.map((r) => r.partialFingerprints['fileQuote/v1'])).size, 1);
  assert.equal(new Set(results.map((r) => r.properties.識別)).size, results.length);
  // 規則の短い説明を、rules と results の両方に持たない
  for (const r of results) assert.notEqual(r.message.text, tool.driver.rules.find((x) => x.id === r.ruleId).shortDescription.text);
});

test('標準のスクリプトとして、一時フォルダの result.json を書き、形のファイルに合う', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-result-'));
  try {
    fs.writeFileSync(path.join(tmp, 'inputs.json'), JSON.stringify(inputs));
    fs.copyFileSync(path.join(here, 'raw-sample', 'raw-sample.json'), path.join(tmp, 'raw.json'));
    const r = spawnSync(process.execPath, [path.join(here, '..', 'build-result.mjs'), '--tmp', tmp], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const c = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared', '確かめる.mjs'), '形', path.join(here, '..', '..', 'references', 'アクセシビリティの検査結果.schema.json'), path.join(tmp, 'result.json')], { encoding: 'utf8' });
    assert.equal(c.status, 0, c.stderr);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('形に外れた結果(違反の kind が fail でも review でもない)は、確かめる.mjs の形 が終了コード 1 にする', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-result-bad-'));
  try {
    const bad = build(inputs, raw);
    bad.runs[0].results[0].kind = 'pass';
    fs.writeFileSync(path.join(tmp, 'result.json'), JSON.stringify(bad));
    const c = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared', '確かめる.mjs'), '形', path.join(here, '..', '..', 'references', 'アクセシビリティの検査結果.schema.json'), path.join(tmp, 'result.json')], { encoding: 'utf8' });
    assert.equal(c.status, 1);
    assert.match(c.stderr, /kind/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('形に外れた raw.json は、終了コード 2 で止まり、result.json を書かない', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-result-raw-'));
  try {
    fs.writeFileSync(path.join(tmp, 'inputs.json'), JSON.stringify(inputs));
    fs.writeFileSync(path.join(tmp, 'raw.json'), JSON.stringify({ axeVersion: raw.axeVersion, screens: [] }));
    const r = spawnSync(process.execPath, [path.join(here, '..', 'build-result.mjs'), '--tmp', tmp], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes('axe-core の生の結果.schema.json に合わない'), r.stderr);
    assert.ok(!fs.existsSync(path.join(tmp, 'result.json')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数がないときと、inputs.json がないときは、終了コード 2 と「理由: 」で止まる', () => {
  const noArg = spawnSync(process.execPath, [path.join(here, '..', 'build-result.mjs')], { encoding: 'utf8' });
  assert.equal(noArg.status, 2);
  assert.match(noArg.stderr, /理由: /);
  const noFile = spawnSync(process.execPath, [path.join(here, '..', 'build-result.mjs'), '--tmp', path.join(os.tmpdir(), 'axe-core-ない')], { encoding: 'utf8' });
  assert.equal(noFile.status, 2);
  assert.match(noFile.stderr, /ユーザーが次にすること: /);
});
