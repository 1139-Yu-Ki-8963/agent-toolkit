#!/usr/bin/env node
// 目的: check-fix.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIX, checkFix, failed, setup } from './fixture.mjs';
const p = setup('check-fix');
try {
  failed(p);
  const next = (value) => JSON.parse(checkFix(p, value).stdout).次;
  const missing = checkFix(p, { ...FIX, 直し: [{ ...FIX.直し[0], 前の文: 'ない文' }] });
  assert.equal(JSON.parse(missing.stdout).次, '6-1', '前の文がないときは作り直す');
  assert.match(missing.stderr, /直す箇所/);
  assert.equal(checkFix(p, { ...FIX, 直し: [{ ...FIX.直し[0], ファイル: 'sample-listing/../../../app.txt' }] }).status, 1, '直す先の一覧にないファイルは中止');
  assert.equal(next(FIX), '6-2');
  assert.equal(checkFix(p, { ...FIX, 外れ: [{ ...FIX.外れ[0], 原因: '決まらない' }] }).status, 1);
  assert.equal(next({ 外れ: [{ ...FIX.外れ[0], 原因: 'skillを作る場所の決まり' }], 直し: [], 決まりの直しの案: ['固定の文を直す'] }), '3-1');
  assert.ok(p.state().止めた理由);
  assert.equal(p.run('check-fix').status, 2);
  console.log('check-fix.test.mjs: すべて合格');
} finally {
  p.remove();
}
