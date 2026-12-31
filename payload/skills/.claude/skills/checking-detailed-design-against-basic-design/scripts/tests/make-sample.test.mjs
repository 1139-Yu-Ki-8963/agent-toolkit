#!/usr/bin/env node
// 目的: make-sample.mjs が、決まりの区分(一致、内容が違う、詳細設計に無い、基本設計に無い、確かめられない)を 1 件以上ずつ持つ見本を書き、2 回流して同じ中身になり、引数がないときに終了コード 2 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs と assets/突き合わせの結果.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('5 つの区分を 1 件以上ずつ持つ見本を書き、2 回流して同じ中身になる', () => {
  const html = () => fs.readFileSync(path.join(tmp, '突き合わせ結果.html'), 'utf8');
  assert.equal(run(tmp).status, 0);
  const first = html();
  assert.ok(first.includes('一致 1 件、不一致 4 件、確かめられない 1 件'));
  assert.ok(first.includes('詳細設計に無い 1 件、内容が違う 3 件、基本設計に無い 1 件。決定の記録あり 1 件'));
  assert.equal(first.includes('make-sample-'), false);
  assert.equal(run(tmp).status, 0);
  assert.equal(html(), first);
});

test('引数がないときは、終了コード 2 と標準エラーの 2 行', () => {
  const r = run();
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
