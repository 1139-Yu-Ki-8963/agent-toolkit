#!/usr/bin/env node
// 目的: check-published.mjs が、置いた HTML が同じ中身なら 0、ないか違うなら 1、引数の誤りなら 2 で終わるかを確かめる
// 引数: なし
// 読むもの: ../check-published.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { run } from './kit.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-published-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const source = path.join(tmp, '元.html');
const kit = path.join(tmp, '渡す 一式');
const target = path.join(kit, 'はじめにお読みください.html');
fs.mkdirSync(kit);
fs.writeFileSync(source, '<p>返品</p>\n');

test('置いたファイルがないときは 1 で終わり、理由と次にすることを出す', () => {
  const result = run('check-published.mjs', [source, kit]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^理由: .*\nユーザーが次にすること: /);
});

test('同じ中身なら 0、違う中身なら 1', () => {
  fs.copyFileSync(source, target);
  assert.equal(run('check-published.mjs', [source, kit]).status, 0);
  fs.writeFileSync(target, '<p>別の中身</p>\n');
  assert.equal(run('check-published.mjs', [source, kit]).status, 1);
});

test('引数が足りないときは 2', () => {
  assert.equal(run('check-published.mjs', [source]).status, 2);
});
