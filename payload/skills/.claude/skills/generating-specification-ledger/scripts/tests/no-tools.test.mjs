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

const shape = (名) => judgeSync({ rules: rules('書いた JSON の形'), inputs: { 名: { 値: 名 }, 道: { 値: 'a.json' }, 次: { 値: '書き直す' }, 中身: { 中身: {} } } }).問題[0];

test('書いた JSON の形: Ajv がないときは 127 で、step 1-2 へ進む', () => {
  const p = shape('つながりの案');
  assert.equal(p.終了, 127, JSON.stringify(p));
  assert.match(p.直し方, /^step 1-2 へ進む/);
});

test('書いた JSON の形: 形のファイルを読めないときは、道具の不足ではないので 1', () => {
  const p = shape('ない形');
  assert.equal(p.終了, 1, JSON.stringify(p));
  assert.doesNotMatch(p.直し方, /step 1-2/);
});

test('答えの入力: Ajv がないときは、候補の一覧でも組の一覧でも 127', () => {
  for (const 種 of ['候補', '組']) {
    const p = judgeSync({ rules: rules('答えの入力'), inputs: { 種: { 値: 種 }, 道: { 値: 'a.json' }, 一時: { 値: empty }, 中身: { 中身: { 組の一覧: [] } } } }).問題[0];
    assert.equal(p.終了, 127, JSON.stringify(p));
  }
});

test('入力の確かめ、書いた台帳: Ajv がないときは 127', () => {
  const dir = path.join(empty, '管理');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, '文書の読み方の設定.json'), '{}');
  const p = judgeSync({ rules: rules('書いた台帳'), inputs: { 事実: { 中身: { dump: '' } }, フォルダ: { 値: dir }, スキルのフォルダ: { 値: SKILL } } }).問題.find((x) => x.場所 === '形');
  assert.equal(p?.終了, 127, JSON.stringify(p));
});
