#!/usr/bin/env node
// 目的: prepare-run.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { put, readPlan, setup } from './fixture.mjs';
const p = setup('prepare-run');
try {
  readPlan(p);
  p.ok('next-run', p.tmp);
  put(path.join(p.subject, 'junk.txt'), 'x');
  assert.equal(p.run('prepare-run', p.tmp).status, 0);
  assert.ok(!fs.existsSync(path.join(p.subject, 'junk.txt')), '戻すコマンドが実行される');
  assert.match(fs.readFileSync(path.join(p.tmp, '最初のメッセージ.md'), 'utf8'), /新しい職員です/);
  assert.equal(p.state().回.length, 1);
  put(path.join(p.verification, 'commands', 'restore.mjs'), 'process.exit(1);\n');
  assert.equal(p.run('prepare-run', p.tmp).status, 1, '戻すコマンドの失敗は 1');
  console.log('prepare-run.test.mjs: すべて合格');
} finally {
  p.remove();
}
