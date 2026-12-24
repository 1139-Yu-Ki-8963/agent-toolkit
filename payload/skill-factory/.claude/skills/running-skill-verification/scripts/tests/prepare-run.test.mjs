#!/usr/bin/env node
// 目的: prepare-run.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { put, readPlan, setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('prepare-run.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('prepare-run');
  try {
    readPlan(p);
    p.ok('next-run', p.tmp);
    put(path.join(p.subject, 'junk.txt'), 'x');
    assert.equal(p.run('prepare-run', p.tmp).status, 0);
    assert.ok(!fs.existsSync(path.join(p.subject, 'junk.txt')), '戻すコマンドが実行される');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(fs.readFileSync(path.join(p.tmp, '最初のメッセージ.md'), 'utf8'), /新しい職員です/);
    assert.equal(p.state().回.length, 1);
    // 識別が、16 桁の 16 進数かを見る
    assert.match(p.state().回[0].識別, /^[0-9a-f]{16}$/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(p.verification, 'runs', '1', '外の状態-前.json'), 'utf8')).標準出力, '0\n');
    put(path.join(p.verification, 'commands', 'restore.mjs'), 'process.exit(1);\n');
    assert.equal(p.run('prepare-run', p.tmp).status, 1, '戻すコマンドの失敗は 1');
  } finally {
    p.remove();
  }
});
