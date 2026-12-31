#!/usr/bin/env node
// 目的: 決まり/順に動かす.json の行 read-after-record が、直したあとの記録では「後の結果」の終了コードを、元に戻したあとの記録では 8 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../shared/順に動かす.mjs と ../決まり/順に動かす.json、.tools/node_modules の Ajv 一式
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

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '順に動かす.mjs');
const run = (over, ...args) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-after-record-test-'));
  try {
    const screen = { 画面のパス: '/orders', 幅: 1440, 利用者: 'staff', 前の写真: '/work/a.png', 後の写真: null, 画面の結果: null, 幅の結果: null, 比べられない理由: null };
    const list = { 確かめる: true, 理由: null, 画面のパス: ['/orders'], 反映の方法: null, 証跡のフォルダ: tmp, 画面: [screen], 開けなかった画面: [], 直したあとに開けなかった画面: [], 反映されていない疑い: false, 後を頼んだ回数: 1, 頼む前の後の番号: 0, 写真で確かめない番号: [], 元に戻した番号: [], 元に戻したファイル: [], レポート: null, 戻したあとの記録: null };
    fs.writeFileSync(path.join(tmp, '写真の一覧.json'), JSON.stringify({ ...list, ...over }));
    const r = spawnSync(process.execPath, [SCRIPT, 'read-after-record', tmp, ...args], { encoding: 'utf8' });
    return { ...r, list: JSON.parse(fs.readFileSync(path.join(tmp, '写真の一覧.json'), 'utf8')) };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};
test('直したあとの記録が中止で終わったときは 5', { skip: AJV_SKIP }, () => {
  const r = run({}, '--stopped', '架空の理由');
  assert.equal(r.status, 5, r.stderr);
  assert.match(r.list.理由, /架空の理由/);
});
test('元に戻したあとの記録では、記録が中止で終わっても 8', { skip: AJV_SKIP }, () => {
  const r = run({ 元に戻した番号: [1], 元に戻したファイル: ['/work/a.css'] }, '--stopped', '架空の理由');
  assert.equal(r.status, 8, r.stderr);
  assert.equal(r.list.戻したあとの記録.理由, '架空の理由');
});
test('引数の形が違うときは 2', () => assert.equal(spawnSync(process.execPath, [SCRIPT, 'read-after-record', 'x', '--stopped'], { encoding: 'utf8' }).status, 2));
