#!/usr/bin/env node
// 目的: 形のファイルを読めないときに、前提ツールの不足(127)でなく、終了コード 1 と、スキルを入れ直す案内を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/ の SQL
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const empty = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'no-tools-'));
after(() => fs.rmSync(empty, { recursive: true, force: true }));
process.env.SKILL_DATA_CHECK_TOOLS = empty;
const rules = (name) => path.join(SKILL, 'scripts', '決まり', `まとめ.sql/${name}.sql`);

const shape = (名) => judgeSync({ rules: rules('書いた JSON の形'), inputs: { 名: { 値: 名 }, 道: { 値: 'a.json' }, 次: { 値: '書き直す' }, 中身: { 中身: {} } } }).問題[0];

test('書いた JSON の形: 形のファイルを読めないときは、前提ツールの不足ではないので 1', () => {
  const p = shape('ない形');
  assert.equal(p.終了, 1, JSON.stringify(p));
  assert.doesNotMatch(p.直し方, /step 1-2/);
});
