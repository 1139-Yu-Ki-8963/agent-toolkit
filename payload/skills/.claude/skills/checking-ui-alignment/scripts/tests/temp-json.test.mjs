#!/usr/bin/env node
// 目的: temp-json.mjs のテスト。形の確かめ、引用の確かめ、引数の読み方を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../temp-json.mjs、../../references/ の形のファイル
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { parseArgs, quoteProblem, readChecked, writeChecked } from '../temp-json.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { tempDir } from './fixture.mjs';

test('形に合う JSON を書いて読み、合わない JSON で止まる', { skip: AJV_SKIP }, (t) => {
  const file = path.join(tempDir(t), 'a.json');
  const good = { 判定: [{ 番号: 1, 答え: 'はい', 理由: '離れて見える' }] };
  writeChecked('判定者の答え', file, good);
  assert.deepEqual(readChecked('判定者の答え', file), good);
  fs.writeFileSync(file, '{"判定":[{"番号":1,"答え":"たぶん","理由":"x"}]}');
  assert.throws(() => readChecked('判定者の答え', file), /形のファイル/);
});
test('引用が違う行にあるときは、正しい行を直し方に出す', (t) => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'a.css'), 'a\nb { top: 1px }\n');
  assert.equal(quoteProblem(dir, { ファイル: 'a.css', 行: 2, 引用: 'top: 1px' }), null);
  assert.match(quoteProblem(dir, { ファイル: 'a.css', 行: 1, 引用: 'top: 1px' }), /行を 2 にする/);
  assert.match(quoteProblem(dir, { ファイル: '../x', 行: 1, 引用: 'a' }), /外にある/);
});
test('同じ引数を 2 回以上受け取り、知らない引数で止まる', () => {
  assert.deepEqual(parseArgs(['--tmp', '/t', '--screen', '/a', '--screen', '/b'], 'x', ['tmp', 'screen']), { tmp: '/t', screen: ['/a', '/b'] });
  assert.throws(() => parseArgs(['--tmp', '/t', '--bad', '1'], 'x', ['tmp']), /使い方/);
});
