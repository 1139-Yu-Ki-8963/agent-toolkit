#!/usr/bin/env node
// 目的: resolve-figure-kind.mjs が、描ける図の種類と対応表にある元の成果物で終了コード 0 と図の描き方(段階の番号、図のファイルの名前、添える成果物)を書き、描けない図の種類、対応表にないファイル名、読めない元の成果物か添える成果物で 1 と中止の 2 行、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の resolve-figure-kind.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'resolve-figure-kind.mjs');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'resolve-figure-kind-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const tmp = path.join(root, 'tmp');
const work = path.join(root, 'work');
const tests = path.join(work, 'skills', 'example-skill', 'tests');
fs.mkdirSync(tmp, { recursive: true });
fs.mkdirSync(tests, { recursive: true });
const record = path.join(tests, '判定の記録.md');
const plan = path.join(tests, 'テスト計画書.md');
fs.writeFileSync(record, '# 判定の記録\n');
fs.writeFileSync(plan, '# テスト計画書\n');

test('判定の結果の図は、段階 8 の図のファイルの名前と、添える成果物 0 件を書く', () => {
  const r = run(tmp, '判定の結果の図', record, '1');
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(fs.readFileSync(path.join(tmp, '図の描き方.json'), 'utf8'));
  assert.equal(o.雛形の章, '判定の結果の図の雛形');
  assert.equal(o.段階の番号, 8);
  assert.equal(o.図のファイルの名前, '8-1-判定の結果の図.svg');
  assert.equal(o.元の成果物のパス, record);
  assert.deepEqual(o.添える成果物, []);
});

test('シナリオの経路の図は、添える成果物が読めないときに 1、置いたあとは 0', () => {
  const r = run(tmp, 'シナリオの経路の図', plan, '2');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 添える成果物 .*構成の案\.md を読めない。\nユーザーが次にすること: /);
  fs.writeFileSync(path.join(work, 'skills', 'example-skill', '構成の案.md'), '# 構成の案\n');
  fs.writeFileSync(path.join(work, '要件定義書.md'), '# 要件定義書\n');
  const ok = run(tmp, 'シナリオの経路の図', plan, '2');
  assert.equal(ok.status, 0, ok.stderr);
  const o = JSON.parse(ok.stdout);
  assert.equal(o.図のファイルの名前, '7-2-シナリオの経路の図.svg');
  assert.deepEqual(o.添える成果物.map((c) => c.名前), ['構成の案', '要件定義書']);
});

test('描けない図の種類、対応表にないファイル名、読めない元の成果物は 1、引数の誤りは 2', () => {
  const a = run(tmp, '配置図', record, '1');
  assert.equal(a.status, 1);
  assert.match(a.stderr, /図の種類「配置図」は、まだ描けない図か、15 種類にない。/);
  const b = run(tmp, '判定の結果の図', path.join(tests, 'メモ.md'), '1');
  assert.equal(b.status, 1);
  assert.match(b.stderr, /元の成果物のファイル名「メモ\.md」が、元の成果物と段階の番号の対応表にない。/);
  const c = run(tmp, '判定の結果の図', path.join(root, 'ない', '判定の記録.md'), '1');
  assert.equal(c.status, 1);
  assert.match(c.stderr, /判定の記録\.md を読めない。/);
  assert.equal(run(tmp, '判定の結果の図', record).status, 2);
  assert.equal(run(tmp, '判定の結果の図', record, '0').status, 2);
});
