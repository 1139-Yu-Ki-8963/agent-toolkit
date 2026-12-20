#!/usr/bin/env node
// 目的: decide-inputs.mjs が、URL とパスから画面の一覧を決め、準備情報の稼働中の URL でパスを URL にし、足りない入力と読めないファイルで終了コード 2 になるかを確かめる
// 引数: なし
// 読むもの: ../decide-inputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decide-inputs.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'decide-inputs-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

function makeE2e(runningUrl) {
  const dir = path.join(tmp, `e2e-${Math.random().toString(36).slice(2)}`);
  fs.mkdirSync(path.join(dir, 'info'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'info', '準備情報.json'), JSON.stringify({ categories: { 環境: { shape: { runningUrl: { value: runningUrl } } } } }));
  return dir;
}

test('URL を 2 つ渡すと、同じ URL を 1 つにして S1、S2 の画面にし、inputs.json を書く', () => {
  const t = path.join(tmp, 't1');
  const r = run('--url', 'http://localhost:3000/a', '--url', 'http://localhost:3000/a', '--url', 'https://example.com/b', '--out', path.join(tmp, 'out1'), '--tmp', t);
  assert.equal(r.status, 0, r.stderr);
  const inputs = JSON.parse(fs.readFileSync(path.join(t, 'inputs.json'), 'utf8'));
  assert.deepEqual(inputs.画面.map((s) => [s.id, s.url]), [['S1', 'http://localhost:3000/a'], ['S2', 'https://example.com/b']]);
  assert.deepEqual(inputs.検査したタグ, ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
  assert.equal(JSON.parse(r.stdout).既存の結果, false);
});

test('パスは、e2e/ の準備情報の稼働中の URL を前に付けて URL にし、出力先の既定は e2e/reports/axe-core になる', () => {
  const e2e = makeE2e('http://127.0.0.1:4000/');
  const t = path.join(tmp, 't2');
  const r = run('--url', '/orders', '--e2e', e2e, '--tmp', t);
  assert.equal(r.status, 0, r.stderr);
  const inputs = JSON.parse(fs.readFileSync(path.join(t, 'inputs.json'), 'utf8'));
  assert.equal(inputs.画面[0].url, 'http://127.0.0.1:4000/orders');
  assert.equal(inputs.出力先, path.join(e2e, 'reports', 'axe-core'));
});

test('出力先に結果の JSON があると、既存の結果が true になる', () => {
  const out = path.join(tmp, 'out3');
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'アクセシビリティの検査結果.json'), '{}');
  const r = run('--url', 'http://localhost/', '--out', out, '--tmp', path.join(tmp, 't3'));
  assert.equal(JSON.parse(r.stdout).既存の結果, true);
});

test('足りない入力と読めないファイルは、終了コード 2 と「理由: 」「ユーザーが次にすること: 」で止まる', () => {
  const cases = [
    [[], 'URL がない'],
    [['--url', 'ftp://x/'], 'URL の形でない'],
    [['--url', '/orders'], 'e2e/ のフォルダがない'],
    [['--url', '/orders', '--e2e', makeE2e('なし')], '「なし」'],
    [['--url', '/orders', '--e2e', path.join(tmp, 'e2e-none')], '読めない'],
    [['--url', 'http://localhost/', '--storage-state', path.join(tmp, 'ない.json')], '読めない'],
    [['--url', 'http://localhost/', '--previous', path.join(tmp, 'ない.json')], '前の回の結果'],
    [['--url'], '値がない'],
  ];
  for (const [args, word] of cases) {
    const r = run('--tmp', path.join(tmp, 'tx'), ...args);
    assert.equal(r.status, 2, `${args.join(' ')} → ${r.status}`);
    assert.match(r.stderr, /理由: /);
    assert.match(r.stderr, /ユーザーが次にすること: /);
    assert.ok(r.stderr.includes(word), `${word} が標準エラーにない: ${r.stderr}`);
  }
});
