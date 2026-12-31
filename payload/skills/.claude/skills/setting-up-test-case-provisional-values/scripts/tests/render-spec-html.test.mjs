#!/usr/bin/env node
// 目的: 決まり/順に動かす.json の行 render-spec-html が、HTML を書いたときは欄「変更なし」を false、同じ中身で書かなかったときは終了コード 3 と true で出し、違う中身の HTML があるときは --yes がなければ終了コード 4 で止まり、--yes があれば上書きし、引数が違うときは終了コード 2 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の決まり/順に動かす.json と shared/HTMLを作る.mjs、このテストの black-box-samples/ の見本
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

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', '順に動かす.mjs');
const sample = path.join(here, 'black-box-samples', 'テストケース-単体.json');
const tmpRoot = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-spec-html-'));
after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, 'render-spec-html', ...a], { encoding: 'utf8' });
const html = path.join(tmpRoot, 'out', '仕様書.html');

test('新しく書いたとき、変更なしは false で、終了コードは 0', () => {
  const r = run(sample, html);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { '変更なし': false });
  assert.ok(fs.existsSync(html));
});

test('同じ中身のとき、書き直さず、終了コード 3 で、変更なしは true', () => {
  const r = run(sample, html);
  assert.equal(r.status, 3, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { '変更なし': true });
});

test('違う中身の HTML があって --yes がないとき、終了コード 4 で止まり、HTML を書き換えない', () => {
  fs.writeFileSync(html, '違う中身');
  const r = run(sample, html);
  assert.equal(r.status, 4);
  assert.equal(fs.readFileSync(html, 'utf8'), '違う中身');
});

test('違う中身の HTML があって --yes があるとき、上書きし、変更なしは false', () => {
  const r = run(sample, html, '--yes');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { '変更なし': false });
  assert.notEqual(fs.readFileSync(html, 'utf8'), '違う中身');
});

test('引数が足りないとき、終了コード 2 で、理由とユーザーが次にすることの 2 行を出す', () => {
  const r = run(sample);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
});

test('JSON が読めないとき、HTMLを作る.mjs の終了コードと標準エラーをそのまま出す', () => {
  const r = run(path.join(tmpRoot, 'ない.json'), html);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
});
