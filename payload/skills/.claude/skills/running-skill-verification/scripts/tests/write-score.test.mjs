#!/usr/bin/env node
// 目的: write-score.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { failed, setup } from './fixture.mjs';
const p = setup('write-score');
try {
  failed(p);
  assert.equal(p.state().回[0].外れ[0].番号, '2');
  assert.match(fs.readFileSync(path.join(p.verification, 'runs', '1', '採点.md'), 'utf8'), /番号 2/);
  p.write('判定の結果.json', { 条件: { 3: { 答え: 'はい', 票: [] } }, 手順と違う動き: [] });
  const r = p.run('write-score', p.tmp);
  assert.equal(r.status, 3);
  assert.ok(r.stdout.startsWith('回の結果\n'));
  console.log('write-score.test.mjs: すべて合格');
} finally {
  p.remove();
}
