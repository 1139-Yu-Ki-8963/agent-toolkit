#!/usr/bin/env node
// 目的: 置き場を見出しの単位にする部品が、入れ子の見出し、同じ名前の見出し、無い見出し、コードの中の「#」を扱い、コマンドが空白、日本語、かっこ、#、% を含むフォルダで動くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../places-to-headings.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { placesToHeadings, resolvePlace } from '../places-to-headings.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'places-to-headings.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'places-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const root = path.join(tmp, '資料 (案)#1 100%');
fs.mkdirSync(root, { recursive: true });
fs.writeFileSync(path.join(root, '承認.md'), '# 1 承認\n\n## 経路\n\n- a\n\n```\n## 中の行\n```\n\n## 例外\n\n- b\n\n## 経路\n\n- c\n');
fs.writeFileSync(path.join(root, '一覧.txt'), '見出しなし\n2 行目\n');
const place = (over) => ({ 情報: '経路', 種類: '詳細設計', ファイル: '承認.md', 見出し: '', ...over });
const shape = (hs) => hs.map((h) => [h['見出し'], h['行の範囲']]);

test('外側の見出しに含まれる置き場は、外側にまとめて情報を足す', () => {
  const { headings, errors } = placesToHeadings([place({ 見出し: '例外', 情報: '失敗' }), place({ 見出し: '承認' })], root);
  assert.deepEqual(errors, []);
  assert.deepEqual(shape(headings), [['1 承認', '1-17']]);
  assert.deepEqual(headings[0]['情報'].sort(), ['失敗', '経路']);
});

test('同じ名前の見出しは全部を出し、行の範囲を持つ置き場はその 1 件にする。コードの中の「#」は見出しにしない', () => {
  assert.deepEqual(shape(resolvePlace(place({ 見出し: '経路' }), root).headings), [['経路', '3-10'], ['経路', '15-17']]);
  assert.deepEqual(shape(resolvePlace(place({ 見出し: '経路', 行の範囲: '15-17' }), root).headings), [['経路', '15-17']]);
  assert.deepEqual(shape(resolvePlace(place({ ファイル: '一覧.txt' }), root).headings), [['', '1-2']]);
});

test('無い見出しと無いファイルは、外れを全部出す', () => {
  const { errors } = placesToHeadings([place({ 見出し: '無い' }), place({ ファイル: '無い.md' })], root);
  assert.equal(errors.length, 2);
});

test('コマンドは、--kind の種類の置き場だけを出し、外れは終了コード 1、引数の誤りは 2 にする', () => {
  const json = path.join(root, 'シナリオ-結合.json');
  const write = (places) => fs.writeFileSync(json, JSON.stringify({ 確定した置き場: places }));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  write([place({ 見出し: '例外' }), place({ 種類: '業務の資料', ファイル: '一覧.txt' })]);
  const r = run(json, root, '--kind', '詳細設計');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(shape(JSON.parse(r.stdout)), [['例外', '11-14']]);
  assert.equal(JSON.parse(run(json, root).stdout).length, 2);
  write([place({ 見出し: '無い' })]);
  assert.equal(run(json, root).status, 1);
  assert.equal(run(json).status, 2);
});
