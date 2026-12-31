#!/usr/bin/env node
// 目的: test-cases.mjs の readJson が先頭の BOM を取り除いて読み、writeJson がフォルダを作って JSON を書き、validateRecord が記録.json の形の外れを返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の test-cases.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readJson, writeJson, validateRecord, preText } from '../../../共通/scripts/test-cases.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'test-cases-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('readJson は、先頭の BOM を取り除いて JSON を読む', () => {
  const p = path.join(tmp, 'bom.json');
  fs.writeFileSync(p, '\uFEFF{"a":1}');
  assert.deepEqual(readJson(p), { a: 1 });
});

test('writeJson は、ないフォルダを作って、末尾に改行を持つ JSON を書く', () => {
  const p = path.join(tmp, '下', '書いた.json');
  writeJson(p, { 行: [] });
  assert.equal(fs.readFileSync(p, 'utf8'), '{\n  "行": []\n}\n');
});

test('validateRecord は、オブジェクトでない記録と、欄「節」のない記録を外れにし、空の節の配列を通す', () => {
  assert.deepEqual(validateRecord([]), ['記録がオブジェクトでない']);
  assert.deepEqual(validateRecord({}), ['節: 配列でない']);
  assert.deepEqual(validateRecord({ 節: [] }), []);
});

const preRow = { 役割: '司書', 役割の仮: [], URL: '/loans', 画面名: '貸し出しの一覧', 画面の仮: [], データ: '貸し出し中の本が 1 冊ある', データの仮: [] };

test('preText は、末尾の「。」を外してから仮の番号を足し、末尾の「。」がない文と同じ 1 つの文にする', () => {
  const want = 'だれ: 司書。画面: 貸し出しの一覧(/loans)。データ: 貸し出し中の本が 1 冊ある(仮-3)。';
  assert.equal(preText({ ...preRow, データ: '貸し出し中の本が 1 冊ある。', データの仮: [3] }), want);
  assert.equal(preText({ ...preRow, データの仮: [3] }), want);
  assert.equal(preText({ ...preRow, 役割: '司書。', 画面名: '貸し出しの一覧。', データ: '貸し出し中の本が 1 冊ある。' }), 'だれ: 司書。画面: 貸し出しの一覧(/loans)。データ: 貸し出し中の本が 1 冊ある。');
});

test('preText は、文の中に仮の番号があるときは足さず、「なし」で始まる画面に括弧を足さない', () => {
  assert.equal(preText({ ...preRow, 役割: '司書(仮-1)', 役割の仮: [1], データ: '本が 1 冊ある(仮-3)。', データの仮: [3] }), 'だれ: 司書(仮-1)。画面: 貸し出しの一覧(/loans)。データ: 本が 1 冊ある(仮-3)。');
  assert.equal(preText({ ...preRow, URL: '', 画面名: 'なし(API だけ)', 画面の仮: [2] }), 'だれ: 司書。画面: なし(API だけ)。データ: 貸し出し中の本が 1 冊ある。');
});
