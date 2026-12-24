#!/usr/bin/env node
// 目的: count-judges.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { collected, judged, prepared, setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('count-judges.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('count-judges');
  try {
    prepared(p);
    collected(p);
    judged(p, ['はい', 'いいえ']);
    assert.equal(p.run('count-judges', p.tmp).status, 5, '割れたら 5');
    judged(p, ['はい', 'いいえ', 'はい']);
    assert.equal(p.run('count-judges', p.tmp).status, 0);
    assert.equal(p.json('判定の結果.json').条件[0].答え, 'はい');
    const quoted = p.json('判定-1.json');
    const undecided = { ...quoted, 判定: [{ 番号: '3', 答え: '決まらない', パス: null, 行: null, 引用: null }] };
    p.write('判定-1.json', undecided);
    p.write('判定-3.json', undecided);
    assert.equal(p.run('count-judges', p.tmp).status, 0);
    assert.equal(p.json('判定の結果.json').条件[0].答え, '決まらない', '挙げる行のない「決まらない」は、そのまま数える');
    const loose = () => {
      p.write('判定-1.json', { ...quoted, 判定: [{ ...quoted.判定[0], 引用: 'ない文字' }] });
      return p.run('count-judges', p.tmp);
    };
    const first = loose();
    assert.equal(first.status, 6, '引用がその行にないときは、数えずに取り直す');
    assert.equal(JSON.parse(first.stdout).次の番号, 1);
    assert.ok(first.stderr.includes('/判定/0'), '外れの欄の場所を出す');
    assert.equal(fs.existsSync(path.join(p.tmp, '判定-1.json')), false, '外れた返り値を残さない');
    assert.equal(loose().status, 6);
    assert.equal(loose().status, 1, '3 回目は中止');
    p.write('判定-1.json', 'x');
    assert.equal(p.run('count-judges', p.tmp).status, 1);
  } finally {
    p.remove();
  }
});
