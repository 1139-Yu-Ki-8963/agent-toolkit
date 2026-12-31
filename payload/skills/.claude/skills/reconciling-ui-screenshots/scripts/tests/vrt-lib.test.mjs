#!/usr/bin/env node
// 目的: vrt-lib.mjs の、画面の名前と識別が同じ入力で同じ値になること、PNG の比べが同じと差ありと大きさ違いを見分けること、readChecked が使う 決まり/形の確かめ.sql が形の外れを返すことを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { captureId, comparePng, conditionName, identityOf, makePng, numberOf, screenId, SKILL_DIR } from '../見た目の差.mjs';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

test('screenId と identityOf は、同じ入力で同じ値になり、別の URL で別の値になる', () => {
  assert.equal(screenId('/orders/1'), screenId('/orders/1'));
  assert.notEqual(screenId('/a-b'), screenId('/a/b'));
  assert.match(screenId('/orders/1'), /^orders-1-[0-9a-f]{6}$/);
  assert.equal(screenId('/'), `root-${screenId('/').slice(-6)}`);
  assert.match(screenId('/注文/一覧'), /^注文-一覧-[0-9a-f]{6}$/);
  assert.equal(conditionName(1280, 'dark'), '1280px-dark');
  assert.equal(captureId('/a', 375, 'light'), `${screenId('/a')}-375px-light`);
  assert.match(identityOf('/a', 1280, 'light'), /^[0-9a-f]{64}$/);
  assert.notEqual(identityOf('/a', 1280, 'light'), identityOf('/a', 1280, 'dark'));
  assert.equal(numberOf('V', 7), 'V007');
});

test('comparePng は、同じ、差あり(違う画素の数と箱)、大きさが違うを見分け、threshold の内の小さな色の違いを同じとする', async () => {
  const flat = await makePng(50, 50, [255, 255, 255]);
  assert.equal((await comparePng(flat, flat)).status, '同じ');
  const dark = await makePng(50, 50, [255, 255, 255], [{ x: 5, y: 6, width: 10, height: 4, color: [0, 0, 0] }]);
  const r = await comparePng(flat, dark);
  assert.equal(r.status, '差あり');
  assert.equal(r.diffPixels, 40);
  assert.deepEqual(r.box, { x: 5, y: 6, width: 10, height: 4 });
  assert.ok(Buffer.isBuffer(r.diffPng));
  assert.equal((await comparePng(flat, await makePng(50, 60, [255, 255, 255]))).status, '大きさが違う');
  assert.equal((await comparePng(flat, await makePng(50, 50, [250, 250, 250]))).status, '同じ', '5 の違いは threshold 0.2 の内');
});

test('決まり/形の確かめ.sql は、形に合う JSON で問題なし、外れの JSON で外れの行を返す', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'vrt-lib-'));
  try {
    const f = path.join(tmp, 'x.json');
    const shapeLines = (name, file) => judgeSync({ rules: path.join(SKILL_DIR, 'scripts', '決まり/形の確かめ.sql'), inputs: { 形: { 値: path.join(SKILL_DIR, 'references', `${name}.schema.json`) }, 道: { 値: file }, 理由: { 値: '' }, 次: { 値: '' } } }).問題.map((p) => p.理由);
    fs.writeFileSync(f, JSON.stringify({ e2eDir: '/x', runScript: 'lib/run-e2e.mjs', users: [], screens: ['/a'] }));
    assert.deepEqual(shapeLines('準備の情報', f), []);
    fs.writeFileSync(f, JSON.stringify({ e2eDir: '/x' }));
    assert.match(shapeLines('準備の情報', f).join('\n'), /runScript: 必須の欄がない/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
