#!/usr/bin/env node
// 目的: write-outputs.mjs が、下書きを既にある DESIGN.md と比べ(--compare)、--yes のときだけ DESIGN.md に書き、同じ中身のときは書かないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-outputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-outputs.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-write-outputs-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [S, ...a], { encoding: 'utf8' });

test('DESIGN.md がないときは、--compare は何も書かず、--yes は書く', () => {
  const tmp = path.join(D, 'a-tmp');
  const design = path.join(D, 'a', 'DESIGN.md');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(path.dirname(design), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'DESIGN.mdの下書き.md'), '新しい\n');
  const c = run('--from', tmp, '--design', design, '--compare');
  assert.equal(c.status, 0);
  assert.equal(fs.existsSync(design), false);
  assert.deepEqual(JSON.parse(c.stdout), { 書き換えの有無: '書く', '上書きする DESIGN.md': null });
  assert.equal(run('--from', tmp, '--design', design, '--yes').status, 0);
  assert.equal(fs.readFileSync(design, 'utf8'), '新しい\n');
});

test('同じ中身のときは終了コード 3 で書かず、違う中身のときは上書きするパスを出す', () => {
  const tmp = path.join(D, 'b-tmp');
  const design = path.join(D, 'b', 'DESIGN.md');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(path.dirname(design), { recursive: true });
  fs.writeFileSync(design, '古い\n');
  fs.writeFileSync(path.join(tmp, 'DESIGN.mdの下書き.md'), '古い\n');
  assert.equal(run('--from', tmp, '--design', design, '--compare').status, 3);
  assert.equal(run('--from', tmp, '--design', design, '--yes').status, 3);
  fs.writeFileSync(path.join(tmp, 'DESIGN.mdの下書き.md'), '変えた\n');
  const c = run('--from', tmp, '--design', design, '--compare');
  assert.equal(c.status, 0);
  assert.equal(JSON.parse(c.stdout)['上書きする DESIGN.md'], design);
  assert.equal(fs.readFileSync(design, 'utf8'), '古い\n');
});

test('引数の誤りと下書きがないときは、終了コード 2 と中止の 2 行を出す', () => {
  const a = run('--from', D);
  assert.equal(a.status, 2);
  assert.match(a.stderr, /^理由: .*\nユーザーが次にすること: /);
  assert.equal(run('--from', path.join(D, 'ない'), '--design', path.join(D, 'x'), '--compare').status, 2);
  assert.equal(run('--from', D, '--design', 'x', '--compare', '--yes').status, 2);
});
