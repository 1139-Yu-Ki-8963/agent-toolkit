#!/usr/bin/env node
// 目的: read-case-numbers.mjs が、「すべて」と、読点か半角のコンマで区切った番号の並び(空白と重なりを含む)を読み、スクリプトで確かめる行の番号を除くことと、読めないとき、すべてスクリプトで確かめるケースのとき、スキルを流して確かめる行にない番号があるときに、中止の 2 行と終了コード 1 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-case-numbers.mjs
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-case-numbers-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
fs.writeFileSync(path.join(tmp, '読んだテスト計画書.json'), JSON.stringify({
  スキルを流して確かめる行: [{ 番号: '3' }, { 番号: '4' }, { 番号: '5' }],
  スクリプトで確かめる行の番号: ['1', '2'],
}));
const run = (v) => spawnSync(process.execPath, [path.join(here, '..', 'read-case-numbers.mjs'), tmp, v], { encoding: 'utf8' });
const read = () => JSON.parse(fs.readFileSync(path.join(tmp, '実施するケースの番号.json'), 'utf8'))['実施するスキルを流して確かめるケースの番号'];

test('「すべて」と番号の並び', () => {
  assert.equal(run('すべて').status, 0);
  assert.equal(read(), 'すべて');
  assert.equal(run('5、 1 ,3、5').status, 0);
  assert.deepEqual(read(), ['3', '5']);
});

test('読めない並びは中止', () => {
  const r = run('3 と 4');
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: 実施するケースの番号 3 と 4 を、読点か半角のコンマで区切った整数の並びとして読めない。\nユーザーが次にすること: 依頼の文の番号を「4、5、6」の形に直して、もう一度実行する。\n');
});

test('すべてスクリプトで確かめるケースのときは中止', () => {
  const r = run('2、1、2');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 実施するケースの番号 1、2 は、すべてスクリプトで確かめるケースである。\nユーザーが次にすること: 依頼の文にスキルを流して確かめるケースの番号を書いて、もう一度実行する。/);
});

test('スキルを流して確かめる行にない番号があるときは中止', () => {
  const r = run('9、3、7');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 実施するケースの番号 7、9 が、テスト計画書のスキルを流して確かめるテストケースにない。\nユーザーが次にすること: テスト計画書のテストケースの表の番号を確かめ、依頼の中の番号を直してから、もう一度実行する。/);
});

test('引数がないときは 2', () => assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'read-case-numbers.mjs'), tmp]).status, 2));
