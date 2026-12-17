#!/usr/bin/env node
// 目的: find-inventory.mjs が、最も新しい画面の見た目の現状調査結果を選び、DESIGN.md がなくても合格し、sha256 の違いと画面の見た目の現状調査結果がないときに中止することと、テストの架空の画面の見た目の現状調査結果.json が決めた形のキーを持つことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-inventory.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture } from '../make-sample.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'find-inventory.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-inventory-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('架空の画面の見た目の現状調査結果.json は、決めた形のキーを持つ', () => {
  const project = writeFixture(path.join(D, 'shape'));
  const inv = JSON.parse(fs.readFileSync(path.join(project, 'design-inventory-results', '2026-01-10-0900', '画面の見た目の現状調査結果.json'), 'utf8'));
  assert.deepEqual(Object.keys(inv), ['調べた範囲', '値', 'CSS変数', '部品', 'クラス', '組', '外部', '文書の候補', '保留', '部品のまとまり']);
  assert.deepEqual(Object.keys(inv['値']), ['色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '字間', '余白', '角の丸み', '影', '動き']);
  assert.deepEqual(Object.keys(inv['値']['色'][0]['出現'][0]), ['ファイル', '行', '引用', 'プロパティ', 'セレクタ']);
  assert.deepEqual(Object.keys(inv['調べた範囲']), ['プロジェクトのフォルダ', '開始日時', '外したフォルダ', '画面のファイルだけ外したフォルダ', '画面のファイルの数', '部品の総数', '文書の候補の総数', 'ファイル']);
  assert.deepEqual(Object.keys(inv['部品'][0]), ['id', 'タグ', '種類の属性', 'クラス', '回数', '出現', '出どころ']);
  assert.deepEqual(Object.keys(inv['値']['色'][0]), ['id', '値', '書き方', '回数', '出現']);
  assert.deepEqual(Object.keys(inv['部品のまとまり'][0]), ['id', 'タグ', '回数', '変種']);
  assert.deepEqual(Object.keys(inv['外部']['読み込み'][0]), ['種類', '先', 'ファイル', '行', '引用', 'リポジトリの中']);
  assert.deepEqual(Object.keys(inv['クラス'].btn), ['回数', 'ファイルの数', '定義がある']);
  assert.deepEqual(Object.keys(inv['組'][0]), ['id', '部品', '重なり', '答え', '理由']);
  assert.deepEqual(Object.keys(inv['保留'][0]), ['種類', '何が', 'ファイル', '行', '引用', 'なぜ', '人が渡すもの', '回数']);
});

test('最も新しい画面の見た目の現状調査結果を選び、DESIGN.md がなくても合格し、sha256 の違いと画面の見た目の現状調査結果がないときは中止する', () => {
  const project = writeFixture(path.join(D, 'find'));
  const old = path.join(project, 'design-inventory-results', '2025-01-01-0000');
  fs.mkdirSync(old);
  fs.writeFileSync(path.join(old, '画面の見た目の現状調査結果.json'), '{ 壊れた古い画面の見た目の現状調査結果');
  let r = run(project);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).css.length, 1);
  fs.appendFileSync(path.join(project, 'css', 'main.css'), '/* 変えた */');
  r = run(project);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 画面の見た目の現状調査結果\.json の sha256 が今のファイルと違う/);
  r = run(D);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /下にフォルダがない/);
  assert.equal(run().status, 2);
});
