#!/usr/bin/env node
// 目的: 決まり/split-bundles.sql が、確定した置き場の業務の資料の見出しを、本文の行の数の和が 2000 行を超えない束に切り、詳細設計の置き場を束に入れず、業務の資料の見出しが 0 件のときに終了コード 1 で止まることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/split-bundles.sql、../places-to-headings.mjs、../shared/書き出す.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'split-bundles-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 見出し一 1-1200 行、見出し二 1201-2000 行、見出し四 2001-2100 行を持つ資料
const lines = Array.from({ length: 2100 }, (_, i) => ({ 0: '## 一', 1200: '## 二', 2000: '## 四' }[i] ?? '本文'));
fs.writeFileSync(path.join(tmp, 'a.md'), lines.join('\n') + '\n');
const place = (見出し, 種類 = '業務の資料') => ({ 情報: '承認や画面遷移の経路', 種類, ファイル: 'a.md', 見出し, 行の範囲: { 一: '1-1200', 二: '1201-2000', 四: '2001-2100' }[見出し] });
const put = (places) => fs.writeFileSync(path.join(tmp, '置き場.json'), JSON.stringify({ 確定した置き場: places }));
const run = () => spawnSync(process.execPath, [script, '決まり/split-bundles.sql', '--事実', 'places-to-headings.mjs', `一時:=${tmp}`, `作業:=${tmp}`], { encoding: 'utf8' });
const bundles = () => JSON.parse(fs.readFileSync(path.join(tmp, '束の一覧.json'), 'utf8'));

test('業務の資料の見出しを、行の数の和が 2000 行を超えない束に、部分の番号 2 から切る', { skip: AJV_SKIP }, () => {
  put([place('一'), place('二'), place('四')]);
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['束の件数'], 2);
  assert.deepEqual(bundles().map((b) => [b['部分の番号'], b['見出し'].map((h) => h['見出し'])]), [[2, ['一', '二']], [3, ['四']]]);
});
test('詳細設計の置き場は、行の表の束に入れない。前の回の JSON を受け取らない', { skip: AJV_SKIP }, () => {
  put([place('一'), place('四', '詳細設計')]);
  assert.equal(run().status, 0);
  assert.deepEqual(bundles().flatMap((b) => b['見出し'].map((h) => h['見出し'])), ['一']);
});
test('業務の資料の見出しが 0 件のとき、終了コード 1 で理由を出す', { skip: AJV_SKIP }, () => {
  put([place('一', '詳細設計')]);
  const r = run();
  assert.equal(r.status, 1);
  assert.ok(r.stderr.startsWith('理由:') && r.stderr.includes('ユーザーが次にすること:'));
});
