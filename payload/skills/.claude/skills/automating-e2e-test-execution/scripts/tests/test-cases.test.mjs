#!/usr/bin/env node
// 目的: test-cases.mjs の readJson が先頭の BOM を取り除いて読み、writeJson がフォルダを作って JSON を書き、validateRecord が記録.json の形の外れを返し、決まり/まとめ.sql/保留の行.sql が点検を通っていない保留の行を外れにすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の test-cases.mjs と 決まり/まとめ.sql/保留の行.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { fileURLToPath } from 'node:url';
import スキル from '../../../共通/scripts/スキル.js';
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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

test('決まり/まとめ.sql/保留の行.sql は、4 点の点検を通っていない保留の行を外れにし、点検を通った保留の行を通す', () => {
  const ok = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
  const rows = [['T-1', '保留(外部の事情)', ok], ['T-2', '保留(外部の事情)', '操作する人 外れた、事前データと場面 通った、手順のとおり 通った、確かめる文 通った']];
  const db = new DatabaseSync(':memory:');
  db.exec(スキル.readSql(fileURLToPath(new URL('../決まり/まとめ.sql/保留の行.sql', import.meta.url))));
  rows.forEach((r, n) => db.prepare('INSERT INTO 保仕 VALUES(?, ?, ?, ?)').run(n, ...r));
  db.prepare('INSERT INTO 保名 VALUES(?, ?)').run('仕分け.json', '突き合わせ.json');
  const out = db.prepare('SELECT 文 FROM 保違 ORDER BY n, k').all().map((v) => v.文);
  db.close();
  assert.equal(out.length, 1);
  // 保留の行として T-2 が出ることを確かめる
  assert.match(out[0], /T-2/);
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
