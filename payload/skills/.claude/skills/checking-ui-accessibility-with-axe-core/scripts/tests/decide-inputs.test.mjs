#!/usr/bin/env node
// 目的: decide-inputs.mjs が、URL とパスから画面の一覧を決め、準備情報の稼働中の URL でパスを URL にし、前の回の結果を一時フォルダに写し、足りない入力と読めないファイルで終了コード 2 になるかを確かめる
// 引数: なし
// 読むもの: ../decide-inputs.mjs、../build-result.mjs、./make-e2e-folder.mjs、./raw-sample/raw-sample.json。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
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
import { build } from '../build-result.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { makeE2e } from './make-e2e-folder.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'decide-inputs.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decide-inputs-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('URL を 2 つ渡すと、同じ URL を 1 つにして S1、S2 の画面にし、inputs.json を書く', { skip: AJV_SKIP }, () => {
  const t = path.join(tmp, 't1');
  const r = run('--url', 'http://localhost:3000/a', '--url', 'http://localhost:3000/a', '--url', 'https://example.com/b', '--out', path.join(tmp, 'out1'), '--tmp', t);
  assert.equal(r.status, 0, r.stderr);
  const inputs = JSON.parse(fs.readFileSync(path.join(t, 'inputs.json'), 'utf8'));
  assert.deepEqual(inputs.画面.map((s) => [s.id, s.url]), [['S1', 'http://localhost:3000/a'], ['S2', 'https://example.com/b']]);
  assert.deepEqual(inputs.検査したタグ, ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
});

test('パスは、e2e/ の準備情報の稼働中の URL を前に付けて URL にし、出力先の既定は e2e/reports/axe-core になる', { skip: AJV_SKIP }, () => {
  const e2e = makeE2e(path.join(tmp, 'e2e-running'), 'http://127.0.0.1:4000/');
  const t = path.join(tmp, 't2');
  const r = run('--url', '/orders', '--e2e', e2e, '--tmp', t);
  assert.equal(r.status, 0, r.stderr);
  const inputs = JSON.parse(fs.readFileSync(path.join(t, 'inputs.json'), 'utf8'));
  assert.equal(inputs.画面[0].url, 'http://127.0.0.1:4000/orders');
  assert.equal(inputs.出力先, path.join(e2e, 'reports', 'axe-core'));
  assert.equal(r.stdout, `${path.join(e2e, 'reports', 'axe-core')}\n`);
  const own = spawnSync(process.execPath, [script, '--url', 'http://localhost/', '--tmp', path.join(tmp, 't2b')], { encoding: 'utf8', cwd: fs.realpathSync(tmp) });
  assert.equal(own.stdout, `${path.join(fs.realpathSync(tmp), 'axe-core-results')}\n`);
});

test('前の回の結果は、一時フォルダの previous.json に写す。形に外れるときは、終了コード 2 で止まる', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, 'out3');
  fs.mkdirSync(out);
  const previous = path.join(out, 'アクセシビリティの検査結果.json');
  const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw-sample', 'raw-sample.json'), 'utf8'));
  const text = `${JSON.stringify(build({ 検査したタグ: ['wcag2a'] }, raw), null, 2)}\n`;
  fs.writeFileSync(previous, text);
  const t = path.join(tmp, 't3');
  const r = run('--url', 'http://localhost/', '--out', out, '--previous', previous, '--tmp', t);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(t, 'previous.json'), 'utf8'), text);
  fs.writeFileSync(previous, '{}');
  const bad = run('--url', 'http://localhost/', '--out', out, '--previous', previous, '--tmp', path.join(tmp, 't4'));
  assert.equal(bad.status, 2);
  assert.ok(bad.stderr.includes('アクセシビリティの検査結果.schema.json に合わない'), bad.stderr);
});

test('足りない入力と読めないファイルは、終了コード 2 と「理由: 」「ユーザーが次にすること: 」で止まる', { skip: AJV_SKIP }, () => {
  const broken = makeE2e(path.join(tmp, 'e2e-broken'), 'http://127.0.0.1:4000/');
  fs.writeFileSync(path.join(broken, 'info', '準備情報.json'), '{}');
  const cases = [
    [[], 'URL がない'],
    [['--url', 'ftp://x/'], 'URL の形でない'],
    [['--url', '/orders'], 'e2e/ のフォルダがない'],
    [['--url', '/orders', '--e2e', makeE2e(path.join(tmp, 'e2e-stop'), 'なし')], '「なし」'],
    [['--url', '/orders', '--e2e', broken], '準備情報.schema.json に合わない'],
    [['--url', '/orders', '--e2e', path.join(tmp, 'e2e-none')], '読めない'],
    [['--url', 'http://localhost/', '--storage-state', path.join(tmp, 'ない.json')], '読めない'],
    [['--url', 'http://localhost/', '--previous', path.join(tmp, 'ない.json')], '前の回の結果'],
    [['--url'], '値がない'],
    [['--ulr', 'http://localhost/'], '使い方に合わない'],
  ];
  for (const [args, word] of cases) {
    const r = run('--tmp', path.join(tmp, 'tx'), ...args);
    assert.equal(r.status, 2, `${args.join(' ')} → ${r.status}`);
    assert.match(r.stderr, /理由: /);
    assert.match(r.stderr, /ユーザーが次にすること: /);
    assert.ok(r.stderr.includes(word), `${word} が標準エラーにない: ${r.stderr}`);
  }
});
