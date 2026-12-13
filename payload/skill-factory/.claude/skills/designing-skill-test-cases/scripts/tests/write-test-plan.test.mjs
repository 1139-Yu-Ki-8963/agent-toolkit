#!/usr/bin/env node
// 目的: write-test-plan.mjs が、書く先(出力先のフォルダの テスト計画書.md)に書かずに、ファイルがないときに書く中身を一時フォルダに作って書く一覧と 0、中身が同じときに書く一覧 0 件と 3、中身が違い --overwrite がないときに書く中身を作らずに 4 と上書きするパスと章「シナリオテストの表」の有無を出し、--overwrite で書く中身を作って 0 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-test-plan.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-test-plan-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'write-test-plan.mjs'), ...a], { encoding: 'utf8' });
let count = 0;
// 下書きを持つ一時フォルダを作る
const work = (draft) => {
  const d = path.join(tmp, `work-${++count}`);
  fs.mkdirSync(d);
  if (draft !== undefined) fs.writeFileSync(path.join(d, 'テスト計画書の下書き.md'), draft);
  return d;
};

test('ファイルがないときは、書く先に書かずに書く中身と書く一覧を作って 0', () => {
  const w = work('# テスト計画書: x\n');
  const out = path.join(tmp, 'out-new', 'tests');
  const r = run(w, out);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(path.join(tmp, 'out-new')), false, '最終出力の置き場に書かない');
  const content = path.join(w, '書く中身', 'テスト計画書.md');
  const expected = { 書く一覧: [{ 書く先: path.join(out, 'テスト計画書.md'), 中身のパス: content, 既にある: false }], 変更なし: [] };
  assert.deepEqual(JSON.parse(r.stdout), expected);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w, '書く一覧.json'), 'utf8')), expected);
  assert.equal(fs.readFileSync(content, 'utf8'), '# テスト計画書: x\n');
});

test('中身が同じなら書く一覧 0 件と 3、違えば書く中身を作らずに 4、--overwrite でも書く先を変えずに書く中身を作って 0', () => {
  const w = work('# テスト計画書: x\n');
  const out = path.join(tmp, 'out-old');
  fs.mkdirSync(out);
  const plan = path.join(out, 'テスト計画書.md');
  fs.writeFileSync(plan, '# テスト計画書: x\n');
  const same = run(w, out);
  assert.equal(same.status, 3);
  assert.deepEqual(JSON.parse(same.stdout), { 書く一覧: [], 変更なし: [plan] });
  assert.equal(fs.existsSync(path.join(w, '書く中身')), false);
  fs.writeFileSync(plan, '# 古い\n\n## シナリオテストの表\n');
  const r = run(w, out);
  assert.equal(r.status, 4);
  assert.deepEqual(JSON.parse(r.stdout), { 上書きするパス: plan, シナリオテストの表: 'ある' });
  assert.equal(fs.existsSync(path.join(w, '書く中身')), false);
  assert.equal(fs.existsSync(path.join(w, '書く一覧.json')), false);
  const o = run(w, out, '--overwrite');
  assert.equal(o.status, 0, o.stderr);
  assert.equal(fs.readFileSync(plan, 'utf8'), '# 古い\n\n## シナリオテストの表\n', '--overwrite でも書く先を変えない');
  assert.equal(JSON.parse(o.stdout).書く一覧[0].既にある, true);
  assert.equal(fs.readFileSync(path.join(w, '書く中身', 'テスト計画書.md'), 'utf8'), '# テスト計画書: x\n');
});

test('前の実行の書く中身と書く一覧は、次の実行で残らない', () => {
  const w = work('# テスト計画書: x\n');
  const out = path.join(tmp, 'out-stale');
  assert.equal(run(w, out).status, 0);
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'テスト計画書.md'), '# テスト計画書: x\n');
  assert.equal(run(w, out).status, 3);
  assert.equal(fs.existsSync(path.join(w, '書く中身')), false);
  assert.equal(fs.existsSync(path.join(w, '書く一覧.json')), false);
});

test('今のファイルが読めないときと、下書きがないときは、終了コード 1 と中止の 2 行', () => {
  const out = path.join(tmp, 'bad');
  fs.mkdirSync(path.join(out, 'テスト計画書.md'), { recursive: true });
  const r = run(work('x\n'), out);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*テスト計画書\.md を読めない。\nユーザーが次にすること: ファイルの権限を確かめてから、もう一度実行する。/);
  assert.equal(run(work(), path.join(tmp, 'x')).status, 1);
});

test('引数が足りないと終了コード 2', () => assert.equal(run(path.join(tmp, 'x')).status, 2));
