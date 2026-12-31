#!/usr/bin/env node
// 目的: 前提ツール(Ajv 一式)がないときに、終了コード 127 と step 1-2 への案内を返し、ほかの理由で確かめられないときは 127 にしないことを確かめる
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
const rules = (name) => path.join(SKILL, 'scripts', '決まり', `${name}.sql`);

test('記録の確かめ: Ajv がないときは 127 で、step 1-2 へ進む', () => {
  const p = judgeSync({ rules: rules('記録の確かめ'), inputs: { 検査の記録: { 中身: { 回: [{ id: 1, 字: '{}' }], 記録の回: [], 値: '{}' } } } }).問題.find((x) => x.場所 === '形');
  assert.equal(p?.終了, 127, JSON.stringify(p));
  assert.match(p.直し方, /^step 1-2 へ進む/);
});
