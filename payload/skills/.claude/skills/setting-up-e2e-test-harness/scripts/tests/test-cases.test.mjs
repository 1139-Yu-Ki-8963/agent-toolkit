#!/usr/bin/env node
// 目的: test-cases.mjs の readJson が先頭の BOM を取り除いて読み、writeJson がフォルダを作って JSON を書き、validateRecord が記録.json の形の外れを返し、heldRows が点検を通っていない保留の行を外れにすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の test-cases.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readJson, writeJson, validateRecord, heldRows } from '../test-cases.mjs';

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

test('heldRows は、4 点の点検を通っていない保留の行を外れにし、点検を通った保留の行を通す', () => {
  const cols = ['ID', '分類', '4 点の点検'];
  const ok = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
  const pcols = ['ID', '根拠'];
  const rows = [['T-1', '保留(外部の事情)', ok], ['T-2', '保留(外部の事情)', '操作する人 外れた、事前データと場面 通った、手順のとおり 通った、確かめる文 通った']];
  const out = heldRows({ cols, rows }, { cols: pcols, rows: [] }, '仕分け.json', '突き合わせ.json');
  assert.equal(out.length, 1);
  // 1 行目の指摘が、T-2 を指すことを確かめるため
  assert.match(out[0], /T-2/);
});
