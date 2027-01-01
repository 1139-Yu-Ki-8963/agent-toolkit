#!/usr/bin/env node
// 目的: 設定のファイルの作り方と確かめ、写真の比べ方を確かめる
// 引数: なし
// 読むもの: スキルの .tools の pixelmatch と pngjs(ないときは比べのテストを飛ばす)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareShots, loadSettings, loadTools } from '../画面の記録.mjs';

const tools = await loadTools().catch(() => null);

test('設定のファイルは、ないときだけ初めの値で作る', () => {
  const repo = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rsc-lib-'));
  try {
    assert.deepEqual(loadSettings(repo).撮る幅, [1280, 375]);
    const file = path.join(repo, 'e2e', 'info', '作業の前後の設定.json');
    fs.writeFileSync(file, '{"反映の方法":"再読み込み","撮る幅":[800]}');
    assert.equal(loadSettings(repo).反映の方法, '再読み込み');
    assert.equal(fs.readFileSync(file, 'utf8'), '{"反映の方法":"再読み込み","撮る幅":[800]}');
    fs.writeFileSync(file, '{"撮る幅":[]}');
    assert.throws(() => loadSettings(repo), /形に合わない/);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('画素と高さの違いを見つける', { skip: !tools }, async () => {
  const make = (height, color) => {
    const png = new tools.PNG({ width: 20, height });
    for (let i = 0; i < 20 * height; i++) png.data.set([...color, 255], i * 4);
    return tools.PNG.sync.write(png);
  };
  const white = make(20, [255, 255, 255]);
  assert.deepEqual([(await compareShots(white, white)).changed, (await compareShots(white, white)).overlay], [false, null]);
  assert.equal((await compareShots(white, make(20, [240, 240, 240]))).changed, true, '小さい色の違いも数える');
  const taller = await compareShots(white, make(30, [255, 255, 255]));
  assert.ok(taller.changed && taller.overlay, '増えたところは違う所');
  const shorter = await compareShots(white, make(10, [255, 255, 255]));
  assert.ok(shorter.changed && !shorter.overlay, '色を付ける所がなければ overlay は null');
});
