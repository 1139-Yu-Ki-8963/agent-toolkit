#!/usr/bin/env node
// 目的: collect-run.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { collected, prepared, put, setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('collect-run.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('collect-run');
  try {
    prepared(p);
    put(path.join(p.subject, 'secret', 'key.txt'), 'x');
    collected(p);
    const dir = path.join(p.verification, 'runs', '1');
    assert.ok(fs.existsSync(path.join(dir, '出力', 'list.md')));
    assert.ok(!fs.existsSync(path.join(dir, '出力', 'secret')), '写さないパスは写さない');
    const scores = JSON.parse(fs.readFileSync(path.join(p.tmp, '機械の採点.json'), 'utf8'));
    assert.deepEqual(scores.条件.map((c) => [c.番号, c.合否]), [['1', 'はい'], ['2', 'はい']]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '外の状態-後.json'), 'utf8')).終了コード, 0);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(fs.readFileSync(path.join(p.tmp, '判定者への指示文.md'), 'utf8'), /番号 3: 一覧は読めるか/);
    assert.equal(p.run('collect-run', p.tmp, 'none').status, 1);
    assert.equal(p.run('collect-run', p.tmp, 'none', '--timeout', '時間超過').status, 0, '時間超過は記録がなくても写す');
    assert.equal(p.run('collect-run', p.tmp).status, 2);
  } finally {
    p.remove();
  }
});
