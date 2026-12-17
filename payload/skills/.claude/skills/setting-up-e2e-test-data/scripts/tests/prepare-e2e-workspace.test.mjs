#!/usr/bin/env node
// 目的: prepare-e2e-workspace.mjs が、工程を渡したときに、書く先を比べた結果で終了コード 4、0 を返し、--write で「同じ」でない書く先だけを書き、古い名前のファイルを止めずに移す手順に入れ、中止のときに理由の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の prepare-e2e-workspace.mjs と e2e-layout.mjs(assets/e2e-layout.json の renamed)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { layout } from '../e2e-layout.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prepare-e2e-workspace.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'prepare-e2e-workspace-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const TIME = 'phase 2 入力の確定=2026-12-10T10:00=2026-12-10T10:05';

test('工程を渡す実行: 初めは 4、書いたあとは 0、記録を雛形で書く', () => {
  const app = path.join(tmp, 'app1');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  let r = run('--compare', app, '結合', '/docs/結合.json', 'なし', TIME);
  assert.equal(r.status, 4, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.書く先の比べた結果.length, 4);
  assert.equal(j.追加する行.length, 5);
  assert.equal(j['git の除外のファイルが効く範囲'], 'このリポジトリだけ');
  r = run('--write', app, '結合', '/docs/結合.json', 'なし', TIME);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(JSON.parse(r.stdout).書く先の比べた結果.every((x) => x.この実行で書いた));
  const rec = fs.readFileSync(path.join(app, 'e2e', 'cases', '結合', '記録.md'), 'utf8');
  assert.match(rec, /^# 結合の記録/);
  assert.match(rec, /\| phase 2 入力の確定 \| 2026-12-10T10:00 \| 2026-12-10T10:05 \|/);
  assert.ok(fs.existsSync(path.join(app, 'e2e', 'work', '.e2e', '突き合わせ-結合.前.json')));
  r = run('--compare', app, '結合', '/docs/結合.json', 'なし', TIME);
  assert.equal(r.status, 0, r.stdout);
});

test('古い名前のファイルがある今の形の e2e/ は、止めずに、欄「古い名前のファイル」を「ある」にし、移す手順に入れる', () => {
  const app = path.join(tmp, 'app2');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  const [old] = layout.renamed;
  for (const rel of ['e2e.config.ts', 'info/準備情報.json', old.from]) { fs.mkdirSync(path.dirname(path.join(app, 'e2e', rel)), { recursive: true }); fs.writeFileSync(path.join(app, 'e2e', rel), 'x\n'); }
  const r = run('--compare', app, '結合', '/docs/結合.json', 'なし', TIME);
  assert.equal(r.status, 4, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.前の形の一式, 'ない');
  assert.equal(j.古い名前のファイル, 'ある');
  assert.deepEqual(j.移す手順, [`${old.from} を ${old.to} に移す`]);
  assert.ok(fs.existsSync(path.join(app, 'e2e', old.from)), '古い名前のファイルを動かさない');
});

test('git のリポジトリでないときは 1 と理由の 2 行', () => {
  const dir = path.join(tmp, 'notgit');
  fs.mkdirSync(dir);
  const r = run('--compare', dir, '結合', '/docs/結合.json', 'なし');
  if (spawnSync('git', ['-C', dir, 'rev-parse']).status === 0) return;
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: /m);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('引数の誤りは 2', () => {
  assert.equal(run('--compare').status, 2);
  assert.equal(run('--x', tmp, '結合', 'なし', 'なし').status, 2);
  assert.equal(run('--compare', tmp, '結合', 'なし', 'なし', 'phase だけ').status, 2);
  assert.equal(run('--compare', tmp, '結合', '/docs/結合.json').status, 2);
  assert.equal(run('--compare', tmp, '結合', '/docs/結合.json', '', TIME).status, 2);
});
