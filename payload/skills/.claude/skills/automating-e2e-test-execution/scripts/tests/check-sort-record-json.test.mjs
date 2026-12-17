#!/usr/bin/env node
// 目的: check-sort-record-json.mjs が、仕分け.json と 記録.json の欄の抜け、決まった欄の外の欄、空の値、決まった値の外の値を外れにし、見本の JSON を通すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-sort-record-json.mjs と、2 つ上の samples/仕分け.json、samples/記録.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateSort, validateRecordFile } from '../check-sort-record-json.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-sort-record-json.mjs');
const samples = path.join(here, '..', '..', 'samples');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-sort-record-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const read = (f) => JSON.parse(fs.readFileSync(path.join(samples, f), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));

test('見本の仕分け.json と 記録.json は、検査に通る', () => {
  assert.deepEqual(validateSort(read('仕分け.json')), []);
  assert.deepEqual(validateRecordFile(read('記録.json')), []);
  for (const [kind, f] of [['仕分け', '仕分け.json'], ['記録', '記録.json']]) {
    const r = spawnSync(process.execPath, [script, kind, path.join(samples, f)], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^問題なし: /);
  }
});

test('仕分け: 欄の抜けと決まった欄の外の欄と空の値と決まった値の外の値を外れにする', () => {
  const ok = read('仕分け.json');
  let s = clone(ok); delete s.行[0].原因;
  assert.match(validateSort(s).join('\n'), /行\[0\]\.原因: 欄がない/);
  s = clone(ok); s.行[0].余分 = 'x';
  assert.match(validateSort(s).join('\n'), /行\[0\]\.余分: 決まった欄の外の欄/);
  s = clone(ok); s.行[1].根拠 = ' ';
  assert.match(validateSort(s).join('\n'), /行\[1\]\.根拠: 空の値/);
  s = clone(ok); s.行[0].分類 = 'わからない';
  assert.match(validateSort(s).join('\n'), /行\[0\]\.分類: 決まった値/);
  s = clone(ok); s.行[0].直したか = '不要';
  assert.match(validateSort(s).join('\n'), /行\[0\]\.直したか: 分類が コードの誤り なので「はい」/);
  s = clone(ok); s.行[0]['4 点の点検'] = '操作する人 通る';
  assert.match(validateSort(s).join('\n'), /4 点の点検: 決まった形の外/);
  s = clone(ok); s.行[1]['判定(はいの数/人数)'] = '3/2';
  assert.match(validateSort(s).join('\n'), /判定\(はいの数\/人数\)/);
  s = clone(ok); s.行[0].ID = 'RS-01';
  assert.match(validateSort(s).join('\n'), /ID: 形が TC-<番号> でない/);
  s = clone(ok); s.工程 = '結果';
  assert.match(validateSort(s).join('\n'), /工程: 決まった値/);
  s = clone(ok); delete s.行;
  assert.match(validateSort(s).join('\n'), /行: 欄がない/);
  s = clone(ok); s.行 = {};
  assert.match(validateSort(s).join('\n'), /行: 配列でない/);
  assert.deepEqual(validateSort({ 工程: '結合', 行: [] }), []);
});

test('記録: 欄の抜けと決まった欄の外の欄と空の値と空の配列を外れにする', () => {
  const ok = read('記録.json');
  let s = clone(ok); delete s.節[0].判定;
  assert.match(validateRecordFile(s).join('\n'), /節\[0\]\.判定: 欄がない/);
  s = clone(ok); s.節[0].余分 = [];
  assert.match(validateRecordFile(s).join('\n'), /決まった欄の外の欄/);
  s = clone(ok); s.節[0].スキル = '';
  assert.match(validateRecordFile(s).join('\n'), /スキル: 空の値/);
  s = clone(ok); s.節[0].実行したコマンド[0].終了コード = '';
  assert.match(validateRecordFile(s).join('\n'), /実行したコマンド\[0\]\.終了コード: 空の値/);
  s = clone(ok); s.節[0].手順ごとの時刻 = [];
  assert.match(validateRecordFile(s).join('\n'), /手順ごとの時刻: 空の配列/);
  s = clone(ok); s.節[0].判定[0].余分 = 'x';
  assert.match(validateRecordFile(s).join('\n'), /判定\[0\]\.余分: 決まった欄の外の欄/);
  s = clone(ok); s.工程 = 'x';
  assert.match(validateRecordFile(s).join('\n'), /工程: 決まった値/);
  s = clone(ok); delete s.節;
  assert.match(validateRecordFile(s).join('\n'), /節: /);
  assert.deepEqual(validateRecordFile({ 工程: '結合', 節: [] }), []);
  assert.deepEqual(validateRecordFile({ 工程: 'なし', 節: [] }), []);
  assert.match(validateSort({ 工程: 'なし', 行: [] }).join('\n'), /工程: 決まった値/);
});

test('CLI: 外れは標準エラーに出して 1、読めない JSON は 1、引数の誤りは 2', () => {
  const f = path.join(tmp, '仕分け.json');
  fs.writeFileSync(f, JSON.stringify({ 工程: '結合', 行: [{ ID: 'TC-001' }] }));
  let r = spawnSync(process.execPath, [script, '仕分け', f], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /行\[0\]\.落ちた実行: 欄がない/);
  fs.writeFileSync(f, '{');
  r = spawnSync(process.execPath, [script, '仕分け', f], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /JSON として読めない/);
  assert.equal(spawnSync(process.execPath, [script, '結果', f], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, '仕分け'], { encoding: 'utf8' }).status, 2);
});
