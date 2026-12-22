#!/usr/bin/env node
// 目的: assemble-part.mjs が、見出しの分け方から部分 1 を、行の表から束の部分を、シナリオの案と覆うべきものと指摘からまとめの部分を作り、覆うべきものの key にない key を終了コード 1 で止めることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../assemble-part.mjs、受注の見本/部分-結合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'assemble-part.mjs');
const part = JSON.parse(fs.readFileSync(path.join(here, '受注の見本', '部分-結合.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'assemble-part-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, obj) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(obj));
const run = (n) => spawnSync(process.execPath, [script, tmp, String(n)], { encoding: 'utf8' });

test('部分 1 は、確かめる範囲と、行の範囲を持つ見出しの分け方を持つ', { skip: AJV_SKIP }, () => {
  put('見出しの分け方.json', { 確かめる範囲: part['確かめる範囲'], 見出しの分け方: part['見出しの分け方'].map((r) => ({ ...r, 行の範囲: '1-2' })) });
  const r = run(1);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(r.stdout.trim(), 'utf8'));
  assert.equal(out['確かめる範囲'], part['確かめる範囲']);
  assert.ok(out['見出しの分け方'].every((x) => x['行の範囲'] === '1-2'));
});
const putSummary = (scenarios, cov, findings) => {
  put('シナリオの案.json', { シナリオ: scenarios, 仮に決めた点: part['仮に決めた点'] });
  put('覆うべきもの.json', cov);
  if (findings) put('指摘.json', { 指摘: findings });
};
test('束の部分は、行の下書きのファイルと、行の表の 4 つの欄と足した印を持つ', { skip: AJV_SKIP }, () => {
  put('束-2-行の下書き.json', { ファイル: part['読んだ範囲']['ファイル'], 行: [] });
  put('束-2-行の表.json', { 行: [{ ファイル: 'a.md', 行番号: 3, 原文: '- 返品できる', 分類: ['結果'], 結果: { 名前: '返品' }, 足した: true }] });
  const r = run(2);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(r.stdout.trim(), 'utf8'));
  assert.deepEqual(out['読んだ範囲']['行の表'], [{ ファイル: 'a.md', 行番号: 3, 原文: '- 返品できる', 分類: ['結果'], 足した: true }]);
  assert.deepEqual(out['読んだ範囲']['候補'], []);
});
test('まとめの部分は、シナリオの案、覆うべきもの、指摘を束ね、key がそろわないとき終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  putSummary(part['シナリオ'], { 覆うべきもの: part['覆うべきもの'], 足りない箇所: part['足りない箇所'] }, [{ key: '指-1', 種類: '欠落', 場所: '返品', ファイル: 'a.md', 行: 1, 問題: '処理の名前がない。', 直し方の案: '名前を書く。', 確かめる相手: '担当者', 影響: '確かめられない。' }]);
  const r = run(3);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(r.stdout.trim(), 'utf8'));
  assert.equal(out['シナリオ'].length, part['シナリオ'].length);
  assert.equal(out['指摘'].length, 1);
  putSummary(part['シナリオ'], { 覆うべきもの: [], 足りない箇所: [] });
  const bad = run(3);
  assert.equal(bad.status, 1);
  assert.ok(bad.stderr.includes('key'));
});
test('結果のファイルがないとき終了コード 1、引数の誤りは終了コード 2', { skip: AJV_SKIP }, () => {
  assert.equal(run(9).status, 1);
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});

test('部分の JSON が形のファイルに合わないとき(シナリオの種類が決まった値の外)、終了コード 1 と欄の場所を返す', { skip: AJV_SKIP }, () => {
  const bad = JSON.parse(JSON.stringify(part['シナリオ']));
  bad[0]['種類'] = '特別';
  putSummary(bad, { 覆うべきもの: part['覆うべきもの'], 足りない箇所: part['足りない箇所'] });
  const r = run(3);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('部分の形.schema.json') && r.stderr.includes('/シナリオ/0/種類'));
});
