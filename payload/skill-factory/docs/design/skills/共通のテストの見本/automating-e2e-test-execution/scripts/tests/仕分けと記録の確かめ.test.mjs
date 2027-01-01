#!/usr/bin/env node
// 目的: shared/まとめ.sql/仕分け.sql と shared/まとめ.sql/記録.sql が、仕分け.json と 記録.json の欄の抜け、決まった欄の外の欄、空の値、決まった値の外の値を外れにし、見本の JSON を通すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の shared/まとめ.sql/仕分け.sql と shared/まとめ.sql/記録.sql と、同じフォルダの 見本の JSON/仕分け.json、見本の JSON/記録.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import { validateRecord } from '../../../共通/scripts/test-cases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.join(here, '..', 'shared');
const validateSort = (obj) => judgeSync({ rules: path.join(shared, 'まとめ.sql/仕分け.sql'), inputs: { 元: { 中身: obj } } }).出す物.行;
const validateRecordFile = (obj) => validateRecord(obj, 'ファイル');
const cli = (kind, file) => spawnSync(process.execPath, [path.join(shared, '書き出す.mjs'), `shared/まとめ.sql/${kind}.sql`, ...(kind === '記録' ? ['単位:=ファイル'] : []), ...(file ? [`元=${file}`] : [])], { encoding: 'utf8' });
const samples = path.join(here, '見本の JSON');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-sort-record-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const read = (f) => JSON.parse(fs.readFileSync(path.join(samples, f), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));

test('見本の仕分け.json と 記録.json は、検査に通る', () => {
  assert.deepEqual(validateSort(read('仕分け.json')), []);
  assert.deepEqual(validateRecordFile(read('記録.json')), []);
  for (const [kind, f] of [['仕分け', '仕分け.json'], ['記録', '記録.json']]) {
    const r = cli(kind, path.join(samples, f));
    assert.equal(r.status, 0, r.stderr);
    // 見本を渡したときの出力が「問題なし: 」で始まることを確かめる
    assert.match(r.stdout, /^問題なし: /);
  }
});

test('仕分け: 欄の抜けと決まった欄の外の欄と空の値と決まった値の外の値を外れにする', () => {
  const ok = read('仕分け.json');
  let s = clone(ok); delete s.行[0].原因;
  // 先頭の行の欄「原因」を消した外れが、行の番号と欄の名前で出ることを確かめる
  assert.match(validateSort(s).join('\n'), /行\[0\]\.原因: 欄がない/);
  s = clone(ok); s.行[0].余分 = 'x';
  // 足した欄「余分」が、決まった欄の外として出ることを確かめる
  assert.match(validateSort(s).join('\n'), /行\[0\]\.余分: 決まった欄の外の欄/);
  s = clone(ok); s.行[1].根拠 = ' ';
  // 2 行目の空白だけの根拠が、空の値として出ることを確かめる
  assert.match(validateSort(s).join('\n'), /行\[1\]\.根拠: 空の値/);
  s = clone(ok); s.行[0].分類 = 'わからない';
  // 「わからない」の分類が、決まった値の外として出ることを確かめる
  assert.match(validateSort(s).join('\n'), /行\[0\]\.分類: 決まった値/);
  s = clone(ok); s.行[0].直したか = '不要';
  // 分類がコードの誤りの行の「不要」に、「はい」を求める外れが出ることを確かめる
  assert.match(validateSort(s).join('\n'), /行\[0\]\.直したか: 分類が コードの誤り なので「はい」/);
  s = clone(ok); s.行[0]['4 点の点検'] = '操作する人 通る';
  // 1 点しか書かない 4 点の点検が、形の外れになることを確かめる
  assert.match(validateSort(s).join('\n'), /4 点の点検: 決まった形の外/);
  s = clone(ok); s.行[1]['判定(はいの数/人数)'] = '3/2';
  // はいの数が人数を超える「3/2」の判定が、欄の名前を持って出ることを確かめる
  assert.match(validateSort(s).join('\n'), /判定\(はいの数\/人数\)/);
  s = clone(ok); s.行[0].ID = 'RS-01';
  // 「RS-01」の ID が、TC の番号の形の外れになることを確かめる
  assert.match(validateSort(s).join('\n'), /ID: 形が TC-<番号> でない/);
  s = clone(ok); s.工程 = '結果';
  // 「結果」の工程が、決まった値の外として出ることを確かめる
  assert.match(validateSort(s).join('\n'), /工程: 決まった値/);
  s = clone(ok); delete s.行;
  // 欄「行」を消した外れが出ることを確かめる
  assert.match(validateSort(s).join('\n'), /行: 欄がない/);
  s = clone(ok); s.行 = {};
  // 欄「行」をオブジェクトにすると、配列の外れになることを確かめる
  assert.match(validateSort(s).join('\n'), /行: 配列でない/);
  assert.deepEqual(validateSort({ 工程: '結合', 行: [] }), []);
});

test('記録: 欄の抜けと決まった欄の外の欄と空の値と空の配列を外れにする', () => {
  const ok = read('記録.json');
  let s = clone(ok); delete s.節[0].判定;
  // 節の欄「判定」を消した外れが、節の番号と欄の名前で出ることを確かめる
  assert.match(validateRecordFile(s).join('\n'), /節\[0\]\.判定: 欄がない/);
  s = clone(ok); s.節[0].余分 = [];
  // 節に足した欄「余分」が、決まった欄の外として出ることを確かめる
  assert.match(validateRecordFile(s).join('\n'), /決まった欄の外の欄/);
  s = clone(ok); s.節[0].スキル = '';
  // 空の字のスキルの名前が、空の値として出ることを確かめる
  assert.match(validateRecordFile(s).join('\n'), /スキル: 空の値/);
  s = clone(ok); s.節[0].実行したコマンド[0].終了コード = '';
  // 空の字の終了コードが、コマンドの番号と欄の名前で出ることを確かめる
  assert.match(validateRecordFile(s).join('\n'), /実行したコマンド\[0\]\.終了コード: 空の値/);
  s = clone(ok); s.節[0].手順ごとの時刻 = [];
  // 空の配列の手順ごとの時刻が外れになることを確かめる
  assert.match(validateRecordFile(s).join('\n'), /手順ごとの時刻: 空の配列/);
  s = clone(ok); s.節[0].判定[0].余分 = 'x';
  // 判定に足した欄「余分」が、判定の番号と欄の名前で出ることを確かめる
  assert.match(validateRecordFile(s).join('\n'), /判定\[0\]\.余分: 決まった欄の外の欄/);
  s = clone(ok); s.工程 = 'x';
  // 「x」の工程が、決まった値の外として出ることを確かめる
  assert.match(validateRecordFile(s).join('\n'), /工程: 決まった値/);
  s = clone(ok); delete s.節;
  // 欄「節」を消した外れが、欄の名前で出ることを確かめる
  assert.match(validateRecordFile(s).join('\n'), /節: /);
  assert.deepEqual(validateRecordFile({ 工程: '結合', 節: [] }), []);
  assert.deepEqual(validateRecordFile({ 工程: 'なし', 節: [] }), []);
  // 仕分けの検査では「なし」の工程が値の外になることを確かめる
  assert.match(validateSort({ 工程: 'なし', 行: [] }).join('\n'), /工程: 決まった値/);
});

test('CLI: 外れは標準エラーに出して 1、読めない JSON は 1、引数の誤りは 2', () => {
  const f = path.join(tmp, '仕分け.json');
  fs.writeFileSync(f, JSON.stringify({ 工程: '結合', 行: [{ ID: 'TC-001' }] }));
  let r = cli('仕分け', f);
  assert.equal(r.status, 1);
  // 欄の足りない仕分けを渡すと、足りない欄の行が標準エラーに出ることを確かめる
  assert.match(r.stderr, /行\[0\]\.落ちた実行: 欄がない/);
  fs.writeFileSync(f, '{');
  r = cli('仕分け', f);
  assert.equal(r.status, 1);
  // 壊れた JSON を渡すと、読めない理由が出ることを確かめる
  assert.match(r.stderr, /JSON として読めない/);
  assert.equal(spawnSync(process.execPath, [path.join(shared, '書き出す.mjs'), 'shared/まとめ.sql/記録.sql', '単位:=結果', `元=${f}`], { encoding: 'utf8' }).status, 2);
  assert.equal(cli('仕分け').status, 2);
});
