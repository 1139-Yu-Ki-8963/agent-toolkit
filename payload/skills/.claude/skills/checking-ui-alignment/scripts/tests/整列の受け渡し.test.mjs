#!/usr/bin/env node
// 目的: 決まり/整列の受け渡し.sql と、それを呼ぶ alignment-list.mjs の部品のテスト。形の確かめと、引数の読み方を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/整列の受け渡し.sql、../alignment-list.mjs、../../references/ の形のファイル
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { parseArgs, receive, send } from '../alignment-list.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { tempDir } from './fixture.mjs';

test('形に合う JSON を書いて読み、合わない JSON で止まる', { skip: AJV_SKIP }, (t) => {
  const file = path.join(tempDir(t), 'a.json');
  const good = { 判定: [{ 番号: 1, 答え: 'はい', 理由: '離れて見える' }] };
  send('判定者の答え', file, good);
  assert.deepEqual(receive('判定者の答え', file), good);
  fs.writeFileSync(file, '{"判定":[{"番号":1,"答え":"たぶん","理由":"x"}]}');
  assert.throws(() => receive('判定者の答え', file), /形のファイル/);
});
test('Ajv 一式がないときは、受け渡しと 2 つの .sql が、形の外れと分けて終了コード 127 で止まる', { skip: AJV_SKIP }, (t) => {
  const tmp = tempDir(t);
  const env = { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(tmp, 'ない') };
  const file = path.join(tmp, '調べ直しの記録.json');
  fs.writeFileSync(file, '{"画面":[]}');
  const here = import.meta.dirname;
  const code = `import { receive, runMain } from ${JSON.stringify(new URL('../alignment-list.mjs', import.meta.url).href)}; runMain(() => receive('調べ直しの記録', ${JSON.stringify(file)}));`;
  const write = path.join(here, '..', '..', '..', '共通', 'scripts', 'shared', '書き出す.mjs');
  for (const args of [['--input-type=module', '-e', code], [write, path.join(here, '..', '決まり/show-recheck.sql'), `記録=${file}`], [write, path.join(here, '..', '決まり/check-written.sql'), `記録=${file}`, `範囲=${file}`]]) {
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', env });
    assert.equal(r.status, 127, r.stderr);
    assert.match(r.stderr, /の形を確かめられない\(/);
  }
});
test('同じ引数を 2 回以上受け取り、知らない引数で止まる', () => {
  assert.deepEqual(parseArgs(['--tmp', '/t', '--screen', '/a', '--screen', '/b'], 'x', ['tmp', 'screen']), { tmp: '/t', screen: ['/a', '/b'] });
  assert.throws(() => parseArgs(['--tmp', '/t', '--bad', '1'], 'x', ['tmp']), /使い方/);
});
