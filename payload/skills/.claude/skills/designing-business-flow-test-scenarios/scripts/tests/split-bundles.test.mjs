#!/usr/bin/env node
// 目的: split-bundles.mjs が、範囲の見出しを、本文の行の数の和が 2000 行を超えない束に切り、前の回に読んだ見出しを除き、範囲の見出しが 0 件で前の回もないときに終了コード 1 で止まることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../split-bundles.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'split-bundles.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'split-bundles-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const row = (name, range, kind) => ({ ファイル: 'a.md', 見出し: name, 行の範囲: range, 分け方: kind, 決め手になった文: 'x' });
const put = (rows) => fs.writeFileSync(path.join(tmp, '見出しの分け方.json'), JSON.stringify({ 確かめる範囲: 'x', 見出しの分け方: rows }));
const run = (prev = 'なし') => spawnSync(process.execPath, [script, tmp, prev], { encoding: 'utf8' });
const bundles = () => JSON.parse(fs.readFileSync(path.join(tmp, '束の一覧.json'), 'utf8'));

test('範囲の見出しを、行の数の和が 2000 行を超えない束に、部分の番号 2 から切る', { skip: AJV_SKIP }, () => {
  put([row('一', '1-1200', '範囲'), row('二', '1201-2000', '範囲'), row('三', '2001-2100', '参照'), row('四', '2101-2200', '範囲')]);
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['束の件数'], 2);
  assert.deepEqual(bundles().map((b) => [b['部分の番号'], b['見出し'].map((h) => h['見出し'])]), [[2, ['一', '二']], [3, ['四']]]);
});
test('前の回に範囲として読んだ見出しを、束に入れない', { skip: AJV_SKIP }, () => {
  put([row('一', '1-10', '範囲'), row('二', '11-20', '範囲')]);
  const prev = path.join(tmp, 'prev.json');
  fs.writeFileSync(prev, JSON.stringify({ 節: { 読んだ範囲: { 見出しの分け方: [row('一', '1-10', '範囲')] } } }));
  assert.equal(run(prev).status, 0);
  assert.deepEqual(bundles()[0]['見出し'].map((h) => h['見出し']), ['二']);
});
test('範囲の見出しが 0 件で前の回もないとき、終了コード 1 で理由を出す', { skip: AJV_SKIP }, () => {
  put([row('一', '1-10', '参照')]);
  const r = run();
  assert.equal(r.status, 1);
  assert.ok(r.stderr.startsWith('理由:') && r.stderr.includes('ユーザーが次にすること:'));
});
