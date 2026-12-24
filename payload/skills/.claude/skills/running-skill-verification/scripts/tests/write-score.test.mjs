#!/usr/bin/env node
// 目的: write-score.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { failed, setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('write-score.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('write-score');
  try {
    failed(p);
    assert.equal(p.state().回[0].外れ[0].番号, '2');
    const record = JSON.parse(fs.readFileSync(path.join(p.verification, 'runs', '1', '採点.json'), 'utf8'));
    assert.deepEqual(record.条件.map((c) => c.合否), ['はい', 'いいえ', 'はい']);
    assert.equal(record.外れ[0].番号, '2');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(record.条件[1].根拠, /終了コード 1/, '機械の条件の根拠を、原因を決める材料に残す');
    assert.equal(record.条件[2].根拠, '判定者の票: はい、はい');
    assert.equal(JSON.parse(fs.readFileSync(path.join(p.tmp, '外れの一覧.json'), 'utf8'))[0].内容, '一覧がある');
    const r = p.run('write-score', p.tmp);
    assert.equal(r.status, 0);
    assert.ok(r.stdout.startsWith('回の結果\n'));
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(r.stdout, /変更なし: .*採点\.json/);
  } finally {
    p.remove();
  }
});
