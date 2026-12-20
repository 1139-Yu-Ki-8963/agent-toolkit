#!/usr/bin/env node
// 目的: show-results.mjs が、差のある画面ごとに状態と違う画素と差の画像のパスを持つ塊と、比べられなかった画面の一覧を表示する文にするかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resultLines } from '../show-results.mjs';
import { writeJson } from '../vrt-lib.mjs';
import { fullItem, fullResult } from './fixtures.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-results.mjs');
const item = (n, status, extra = {}) => ({ number: `R00${n}`, url: `/p${n}`, width: 1280, scheme: 'light', status, diffPixels: 0, diffRatio: 0, note: '備考', currentFile: `今の写真/p${n}.png`, diffFile: null, ...extra });
const result = { summary: { total: 4, same: 1, diff: 2, other: 1 }, items: [item(1, '同じ'), item(2, '差あり', { diffPixels: 300, diffRatio: 0.0188, diffFile: '差の画像/p2.png' }), item(3, '大きさが違う'), item(4, '環境が違う', { note: 'browserVersion が違う' })] };

test('resultLines は、差のある画面ごとの塊と、比べられなかった画面の一覧を作る', () => {
  const text = resultLines(result).join('\n');
  assert.match(text, /^\*\*差のある画面と差の画像の一覧\*\*/);
  assert.match(text, /件数: 差あり 2 件、同じ 1 件、そのほか 1 件\(全 4 件\)/);
  assert.match(text, /\*\*R002 \/p2\(幅 1280px、light\)\*\*\n- 状態: 差あり\n- 違う画素: 300\(1\.88%\)\n- 差の画像: e2e\/reports\/見た目の差\/差の画像\/p2\.png/);
  assert.match(text, /差の画像: なし\(大きさが違うので/);
  assert.match(text, /\*\*比べられなかった画面の一覧\*\*\n- R004 \/p4.*環境が違う。browserVersion が違う/);
  assert.ok(!/R001/.test(text), '同じ画面は一覧に出さない');
});

test('show-results.mjs は、結果を読んで表示する文を出して 0、結果がないとき 2 で終わる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-results-'));
  try {
    assert.equal(spawnSync(process.execPath, [script, '--tmp', tmp], { encoding: 'utf8' }).status, 2);
    writeJson(path.join(tmp, 'result', '結果.json'), fullResult([fullItem(1, '同じ'), fullItem(2, '差あり', { diffPixels: 3, diffRatio: 0.01, currentFile: '今の写真/p2.png', diffFile: '差の画像/p2.png' })]));
    const r = spawnSync(process.execPath, [script, '--tmp', tmp], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /R002/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
