#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/整列の受け渡し.sql と、それを呼ぶ alignment-list.mjs の部品のテスト。形の確かめと、引数の読み方を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/まとめ.sql/整列の受け渡し.sql、../alignment-list.mjs、../../references/ の形のファイル
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { parseArgs, receive, send } from '../alignment-list.mjs';
import { tempDir } from './fixture.mjs';

test('形に合う JSON を書いて読み、合わない JSON で止まる', (t) => {
  const file = path.join(tempDir(t), 'a.json');
  const good = { 判定: [{ 番号: 1, 答え: 'はい', 理由: '離れて見える' }] };
  send('判定者の答え', file, good);
  assert.deepEqual(receive('判定者の答え', file), good);
  fs.writeFileSync(file, '{"判定":[{"番号":1,"答え":"たぶん","理由":"x"}]}');
  assert.throws(() => receive('判定者の答え', file), /形のファイル/);
});
test('同じ引数を 2 回以上受け取り、知らない引数で止まる', () => {
  assert.deepEqual(parseArgs(['--tmp', '/t', '--screen', '/a', '--screen', '/b'], 'x', ['tmp', 'screen']), { tmp: '/t', screen: ['/a', '/b'] });
  assert.throws(() => parseArgs(['--tmp', '/t', '--bad', '1'], 'x', ['tmp']), /使い方/);
});
