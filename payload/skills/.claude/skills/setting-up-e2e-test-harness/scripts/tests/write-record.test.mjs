#!/usr/bin/env node
// 目的: write-record.mjs が、記録の下書きの見出しと 4 つの節を確かめ、記録のパスが「ない」「同じ」「違う」のときに正しく書くか書かないかと、終了コード 0、1、2 を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-record.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-record.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-record-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const body = (p, extra = '') => `# ${p === undefined ? 'E2E テストを実行する仕組み' : p}の記録\n\n## 手順ごとの時刻\n\n## 実行したコマンド\n\n## 判定\n\n## 手順書で進められなかった点\n${extra}`;
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });

test('工程を渡した記録が、ないときは書き、同じときは書かず、違うときは書き直す', () => {
  const draft = path.join(tmp, '記録.md');
  const target = path.join(e2e, 'cases', '結合', '記録.md');
  fs.writeFileSync(draft, body('結合'));
  let r = run(draft, e2e, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `ない: ${target}`);
  assert.equal(fs.readFileSync(target, 'utf8'), body('結合'));
  const before = fs.statSync(target).mtimeMs;
  r = run(draft, e2e, '結合');
  assert.equal(r.stdout.trim(), `同じ: ${target}`);
  assert.equal(fs.statSync(target).mtimeMs, before);
  fs.writeFileSync(draft, body('結合', '| x | y | z |\n'));
  r = run(draft, e2e, '結合');
  assert.equal(r.stdout.trim(), `違う: ${target}`);
  assert.equal(fs.readFileSync(target, 'utf8'), body('結合', '| x | y | z |\n'));
});

test('工程を渡さない記録は、見出し「E2E テストを実行する仕組みの記録」を求め、info/記録.md に書く', () => {
  const draft = path.join(tmp, '仕組みの記録.md');
  fs.writeFileSync(draft, body(undefined));
  const r = run(draft, e2e);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `ない: ${path.join(e2e, 'info', '記録.md')}`);
  assert.equal(fs.readFileSync(path.join(e2e, 'info', '記録.md'), 'utf8'), body(undefined));
  fs.writeFileSync(draft, body('結合'));
  const bad = run(draft, e2e);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /E2E テストを実行する仕組みの記録/);
});

test('節が足りない下書きは 1 で、書かない', () => {
  const draft = path.join(tmp, '足りない.md');
  fs.writeFileSync(draft, '# 総合の記録\n\n## 判定\n');
  const r = run(draft, e2e, '総合');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /手順ごとの時刻/);
  assert.equal(fs.existsSync(path.join(e2e, 'cases', '総合', '記録.md')), false);
});

test('引数が足りないときと、下書きを読めないときは 2 で、理由を出す', () => {
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, '記録.md'), e2e, '結合', 'x').status, 2);
  const r = run(path.join(tmp, 'ない.md'), e2e, '結合');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: /m);
});
