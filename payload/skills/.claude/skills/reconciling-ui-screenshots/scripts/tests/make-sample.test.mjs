#!/usr/bin/env node
// 目的: make-sample.mjs が、架空の入力で見本(報告の HTML とチャットの表示の文)を書き、2 回流しても同じ中身になるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '見た目の差.mjs');

test('make-sample.mjs は、見本を書き、2 回流しても同じ中身で、引数の誤りで 2 を返す', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
  try {
    const run = (dir) => spawnSync(process.execPath, [script, 'make-sample', dir], { encoding: 'utf8' });
    assert.equal(run(path.join(tmp, 'a')).status, 0);
    assert.equal(run(path.join(tmp, 'b')).status, 0);
    for (const f of ['見た目の差のレポート.html', '差のある画面と差の画像の一覧.txt']) assert.ok(fs.readFileSync(path.join(tmp, 'a', f)).equals(fs.readFileSync(path.join(tmp, 'b', f))), `${f} は 2 回流しても同じ`);
    const txt = fs.readFileSync(path.join(tmp, 'a', '差のある画面と差の画像の一覧.txt'), 'utf8');
    assert.match(txt, /R002 \/orders\/1/);
    assert.match(txt, /R003 \/orders\/2/);
    assert.match(txt, /そのほか 1 件/);
    assert.ok(!txt.includes(tmp), '一時フォルダのパスを持たない');
    assert.equal(spawnSync(process.execPath, [script, 'make-sample'], { encoding: 'utf8' }).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
