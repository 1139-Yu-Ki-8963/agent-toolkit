#!/usr/bin/env node
// 目的: prepare-e2e-workspace.mjs が、工程を渡したときに、書く先を比べた結果で終了コード 5、0 を返し、--write で「同じ」でない書く先だけを書き、古い名前のファイルを止めずに移す手順に入れ、中止のときに理由の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の prepare-e2e-workspace.mjs と e2e-layout.mjs(../共通/assets/e2e-layout.json の renamed)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { layout } from '../../../共通/scripts/e2e-layout.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'prepare-e2e-workspace-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, table, 'prepare-e2e-workspace', ...a], { encoding: 'utf8' });

test('工程を渡す実行: 初めは 5、書いたあとは 0、記録.json を雛形で書く', () => {
  const app = path.join(tmp, 'app1');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  let r = run('--compare', app, '結合');
  assert.equal(r.status, 5, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.書く先の比べた結果.length, 4);
  assert.equal(j.追加する行.length, 5);
  assert.equal(j['git の除外のファイルが効く範囲'], 'このリポジトリだけ');
  r = run('--write', app, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(JSON.parse(r.stdout).書く先の比べた結果.every((x) => x.この実行で書いた));
  const recFile = path.join(app, 'e2e', 'cases', '結合', '記録.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(recFile, 'utf8')), { 工程: '結合', 節: [] });
  assert.ok(fs.existsSync(path.join(app, 'e2e', 'work', '.e2e', '突き合わせ-結合.前.json')));
  r = run('--compare', app, '結合');
  assert.equal(r.status, 0, r.stdout);
});

test('古い名前のファイルがある今の形の e2e/ は、止めずに、欄「古い名前のファイル」を「ある」にし、移す手順に入れる', () => {
  const app = path.join(tmp, 'app2');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  const [old] = layout.renamed;
  for (const rel of ['e2e.config.ts', 'info/準備情報.json', old.from]) { fs.mkdirSync(path.dirname(path.join(app, 'e2e', rel)), { recursive: true }); fs.writeFileSync(path.join(app, 'e2e', rel), 'x\n'); }
  const r = run('--compare', app, '結合');
  assert.equal(r.status, 5, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.前の形の一式, 'ない');
  assert.equal(j.古い名前のファイル, 'ある');
  assert.deepEqual(j.移す手順, [`${old.from} を ${old.to} に移す`]);
  assert.ok(fs.existsSync(path.join(app, 'e2e', old.from)), '古い名前のファイルを動かさない');
});

test('git のリポジトリでないときは 1 と理由の 2 行', () => {
  const dir = path.join(tmp, 'notgit');
  fs.mkdirSync(dir);
  const r = run('--compare', dir, '結合');
  if (spawnSync('git', ['-C', dir, 'rev-parse']).status === 0) return;
  assert.equal(r.status, 1);
  // 標準エラーに、理由の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
  // 標準エラーに、ユーザーが次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('引数の誤りは 2', () => {
  assert.equal(run('--compare').status, 2);
  assert.equal(run('--x', tmp, '結合').status, 2);
  assert.equal(run('--compare', tmp, '結合', '余分').status, 2);
  assert.equal(run('--compare', tmp, '').status, 2);
});

test('記録.json が前の節を持つときは、書き直さず「同じ」とし、形が合わないときは 1 で止める', () => {
  const app = path.join(tmp, 'app3');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  assert.equal(run('--write', app, '結合').status, 0);
  const rec = path.join(app, 'e2e', 'cases', '結合', '記録.json');
  const sec = { スキル: 'automating-e2e-test-execution', 手順ごとの時刻: [{ 段: 'step 2-1', 始めた時刻: '10:00', 終えた時刻: '10:01' }], 実行したコマンド: [{ 時刻: '10:02', コマンド: 'node x', サンドボックスの中か外か: '外', 終了コード: '0' }], 判定: [], 手順書で進められなかった点: [] };
  fs.writeFileSync(rec, JSON.stringify({ 工程: '結合', 節: [sec] }));
  const r = run('--write', app, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).書く先の比べた結果.find((x) => x.書く先の名前 === 'record').結果, '同じ');
  assert.equal(JSON.parse(fs.readFileSync(rec, 'utf8')).節.length, 1);
  fs.writeFileSync(rec, JSON.stringify({ 工程: '結合', 節: [{ スキル: 'x' }] }));
  const bad = run('--compare', app, '結合');
  assert.equal(bad.status, 1);
  // 失敗したときに、理由の行が出ることを確かめるため
  assert.match(bad.stderr, /^理由: /m);
});
