#!/usr/bin/env node
// 目的: check-run.mjs の終了コードと、記録の抜けと違う写しを止めるかを確かめる
// 引数: なし
// 読むもの: ../../references/ の、check-run.mjs と前の step のスクリプトが読む形のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { failed, passed, readPlan, setup } from './fixture.mjs';

test('check-run.mjs の終了コード', { skip: AJV_SKIP }, () => {
  const p = setup('check-run');
  const q = setup('check-run-passed');
  try {
    failed(p);
    const copy = path.join(p.verification, 'runs', '1', '出力', 'list.md');
    const first = p.run('check-run', p.tmp);
    assert.equal(first.status, 5, first.stderr);
    fs.appendFileSync(copy, 'x');
    const changed = p.run('check-run', p.tmp);
    assert.equal(changed.status, 1, '題材と違う写しは止める');
    assert.ok(changed.stderr.includes('list.md'));
    fs.copyFileSync(path.join(p.subject, 'list.md'), copy);
    fs.appendFileSync(path.join(p.verification, 'runs', '1', '会話の記録.jsonl'), 'x');
    assert.ok(p.run('check-run', p.tmp).stderr.includes('会話の記録'), '元と違う会話の記録は止める');
    p.write('回の状況.json', { ...p.json('回の状況.json'), 会話の記録のハッシュ: null });
    assert.equal(p.run('check-run', p.tmp).status, 5, '元の会話の記録がないときは比べない');
    const record = path.join(p.verification, 'runs', '1', '採点.json');
    const score = fs.readFileSync(record, 'utf8');
    // 状態は変えずに、採点の記録の答えだけを変えて、2 つの食い違いを作る
    fs.writeFileSync(record, score.replace('"いいえ"', '"はい"'));
    assert.ok(p.run('check-run', p.tmp).stderr.includes('採点.json と違う'), '状態と違う採点の記録は止める');
    fs.rmSync(record);
    assert.equal(p.run('check-run', p.tmp).status, 1, '記録がないときは止める');
    assert.equal(p.run('check-run', p.root).status, 2);
    readPlan(q);
    passed(q);
    assert.equal(q.run('check-run', q.tmp).status, 0, '外れがないときは 0');
  } finally {
    p.remove();
    q.remove();
  }
});
