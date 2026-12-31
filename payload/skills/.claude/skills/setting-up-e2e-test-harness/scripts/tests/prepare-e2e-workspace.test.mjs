#!/usr/bin/env node
// 目的: prepare-e2e-workspace.mjs が、書く先を比べた結果で終了コード 5 と 0 を返し、--write で「同じ」でない書く先だけを書き、このスキルの記録の初めで記録を書き、古い名前のファイルの移す手順を出し、中止のときに理由の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の prepare-e2e-workspace.mjs と、2 つ上の assets/記録の初め.json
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
import { validateRecord } from '../../../共通/scripts/test-cases.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'prepare-e2e-workspace-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, table, 'prepare-e2e-workspace', ...a], { encoding: 'utf8' });
const TIME = 'phase 2 入力の確定=2026-12-10T10:00=2026-12-10T10:05';

test('初めは 5、書いたあとは 0、記録を info/記録.json にこのスキルの記録の初め(記録の検査を通る JSON)で書く', () => {
  const app = path.join(tmp, 'app1');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  let r = run('--compare', app, TIME);
  assert.equal(r.status, 5, r.stderr);
  const j = JSON.parse(r.stdout);
  // 書く先は、作業のフォルダと git の除外のファイルと記録の 3 つ
  assert.equal(j.書く先の比べた結果.length, 3);
  assert.equal(j.追加する行.length, 5);
  assert.equal(j['git の除外のファイルが効く範囲'], 'このリポジトリだけ');
  assert.equal(j.古い名前のファイル, 'ない');
  assert.ok(j.書く先.every((p) => !p.パス.includes('cases/')), JSON.stringify(j.書く先));
  r = run('--write', app, TIME);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(JSON.parse(r.stdout).書く先の比べた結果.every((x) => x.この実行で書いた));
  const rec = JSON.parse(fs.readFileSync(path.join(app, 'e2e', 'info', '記録.json'), 'utf8'));
  assert.deepEqual(validateRecord(rec, 'ファイル'), []);
  assert.equal(rec.工程, 'なし');
  assert.deepEqual(rec.節[0].手順ごとの時刻, [{ 段: 'phase 2 入力の確定', 始めた時刻: '2026-12-10T10:00', 終えた時刻: '2026-12-10T10:05' }]);
  assert.equal(rec.節[0].スキル, 'setting-up-e2e-test-harness');
  assert.equal(fs.existsSync(path.join(app, 'e2e', 'info', '記録.md')), false);
  assert.equal(fs.existsSync(path.join(app, 'e2e', 'work', '.e2e')), true);
  assert.deepEqual(fs.readdirSync(path.join(app, 'e2e', 'work', '.e2e')), []);
  r = run('--compare', app, TIME);
  assert.equal(r.status, 0, r.stdout);
});

test('古い名前のファイルがあるときは、止めずに、欄「古い名前のファイル」を「ある」にし、移す手順を欄「移す手順」に入れる', () => {
  const app = path.join(tmp, 'app3');
  fs.mkdirSync(path.join(app, 'e2e', 'info'), { recursive: true });
  fs.mkdirSync(path.join(app, 'e2e', 'lib'), { recursive: true });
  spawnSync('git', ['init', '-q', app]);
  for (const f of ['e2e.config.ts', 'info/準備情報.json', 'info/記録-土台.md', 'lib/準備の確かめ-土台.e2e.ts']) fs.writeFileSync(path.join(app, 'e2e', f), 'x\n');
  const r = run('--compare', app, TIME);
  assert.equal(r.status, 5, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.前の形の一式, 'ない');
  assert.equal(j.古い名前のファイル, 'ある');
  // 移す手順の 2 行がそろうことを、順によらず確かめるため並べて比べる
  assert.deepEqual(j.移す手順.sort(), ['info/記録-土台.md を info/記録.json に移す', 'lib/準備の確かめ-土台.e2e.ts を lib/準備の確かめ.e2e.ts に移す'].sort());
});

test('git のリポジトリでないときは 1 と理由の 2 行', () => {
  const dir = path.join(tmp, 'notgit');
  fs.mkdirSync(dir);
  const r = run('--compare', dir);
  if (spawnSync('git', ['-C', dir, 'rev-parse']).status === 0) return;
  assert.equal(r.status, 1);
  // 「理由: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^理由: /m);
  // 「ユーザーが次にすること: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('引数の誤りは 2', () => {
  assert.equal(run('--compare').status, 2);
  assert.equal(run('--x', tmp).status, 2);
  assert.equal(run('--compare', tmp, 'phase だけ=1').status, 2);
  assert.equal(run('--compare', tmp, '結合', 'なし', 'なし').status, 2);
  assert.equal(run('--compare', tmp, TIME, 'x').status, 2);
});
