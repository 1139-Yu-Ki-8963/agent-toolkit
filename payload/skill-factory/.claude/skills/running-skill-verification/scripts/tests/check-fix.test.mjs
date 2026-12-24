#!/usr/bin/env node
// 目的: check-fix.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIX, checkFix, failed, setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('check-fix.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('check-fix');
  try {
    failed(p);
    const next = (value) => JSON.parse(checkFix(p, value).stdout).次;
    const missing = checkFix(p, { ...FIX, 直し: [{ ...FIX.直し[0], 前の文: 'ない文' }] });
    assert.equal(missing.status, 1, '前の文がないときは直す');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(missing.stderr, /直す箇所:\n- \/直し\/0\/前の文: /);
    assert.equal(checkFix(p, { ...FIX, 直し: [{ ...FIX.直し[0], ファイル: 'sample-listing/../../../app.txt' }] }).status, 1, '直す先の一覧にないファイルは直す');
    assert.equal(next(FIX), '6-2');
    checkFix(p, { ...FIX, 直し: [{ ...FIX.直し[0], 前の文: 'ない文' }], 決まりの直しの案: ['前の案'] });
    assert.deepEqual(p.state().決まりの直しの案, [], '外れた案の決まりの案は残さない');
    assert.ok(checkFix(p, { ...FIX, 直し: [{ ...FIX.直し[0], 後の文: FIX.直し[0].前の文 }] }).stderr.includes('/直し/0/後の文: '), '中身が変わらない直しは直す');
    assert.equal(next(FIX), '6-2', '通ると、外れの数え直しになる');
    assert.equal(checkFix(p, { ...FIX, 外れ: [{ ...FIX.外れ[0], 原因: '決まらない' }] }).status, 5);
    assert.equal(next({ 外れ: [{ ...FIX.外れ[0], 原因: 'skillを作る場所の決まり' }], 直し: [], 決まりの直しの案: ['固定の文を直す'] }), '3-1');
    assert.ok(p.state().止めた理由);
    assert.equal(checkFix(p, { ...FIX, 外れ: [{ ...FIX.外れ[0], パス: p.plan, 引用: '# 検証計画' }] }).status, 1, '回のフォルダの外の根拠は直す');
    assert.equal(checkFix(p, { 外れ: [] }).status, 1);
    const third = checkFix(p, { 外れ: [] });
    assert.equal(third.status, 5, '3 回目の外れは中止');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(third.stderr, /3 回続けて確かめに外れた.*\nユーザーが次にすること: /);
    assert.equal(p.run('check-fix').status, 2);
  } finally {
    p.remove();
  }
});
