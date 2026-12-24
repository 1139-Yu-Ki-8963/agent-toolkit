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
const target = path.join(kit, 'これだけお読みください.html');
fs.mkdirSync(kit);
fs.writeFileSync(source, '<p>返品</p>\n');
// 理由の行が、検査の名前とファイルのパスの両方を持つ
const assertNamed = (stderr) => assert.ok(stderr.startsWith(`理由: 置いた説明の HTML の中身: ${target} `), stderr);

test('置いたファイルがないときは 1 で終わり、理由と次にすることを出す', () => {
  const result = run('check-published.mjs', [source, kit]);
  assert.equal(result.status, 1);
  // 2 行が、この順で続くことを見る
  assert.match(result.stderr, /^理由: .*\nユーザーが次にすること: /);
  assertNamed(result.stderr);
});

test('同じ中身なら 0、違う中身なら 1', () => {
  fs.copyFileSync(source, target);
  assert.equal(run('check-published.mjs', [source, kit]).status, 0);
  fs.writeFileSync(target, '<p>別の中身</p>\n');
  const changed = run('check-published.mjs', [source, kit]);
  assert.equal(changed.status, 1);
  assertNamed(changed.stderr);
});

test('引数が足りないときは 2', () => {
  assert.equal(run('check-published.mjs', [source]).status, 2);
});

test('確かめた HTML だけがないときは、そのパスを出す', () => {
  fs.copyFileSync(source, target);
  const missing = path.join(tmp, 'ない.html');
  const result = run('check-published.mjs', [missing, kit]);
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes(`${missing} を読めない`) && !result.stderr.includes(target), result.stderr);
});
