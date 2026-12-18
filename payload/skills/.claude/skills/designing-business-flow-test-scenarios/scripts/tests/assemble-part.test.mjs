#!/usr/bin/env node
// 目的: assemble-part.mjs が、見出しの分け方から部分 1 を、束ごとの 3 つの結果から部分 2 以上を作り、覆うべきものの key にない key を終了コード 1 で止めることを確かめる。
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

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'assemble-part.mjs');
const part = JSON.parse(fs.readFileSync(path.join(here, '受注の見本', '部分-結合.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'assemble-part-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, obj) => fs.writeFileSync(path.join(tmp, name), JSON.stringify(obj));
const run = (n) => spawnSync(process.execPath, [script, tmp, String(n)], { encoding: 'utf8' });

test('部分 1 は、確かめる範囲と、行の範囲を除いた見出しの分け方を持つ', () => {
  put('見出しの分け方.json', { 確かめる範囲: part['確かめる範囲'], 見出しの分け方: part['見出しの分け方'].map((r) => ({ ...r, 行の範囲: '1-2' })) });
  const r = run(1);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(r.stdout.trim(), 'utf8'));
  assert.equal(out['確かめる範囲'], part['確かめる範囲']);
  assert.ok(out['見出しの分け方'].every((x) => !('行の範囲' in x)));
});
test('部分 2 は、束の 3 つの結果を束ね、key がそろわないとき終了コード 1 で止まる', () => {
  put('束-2-候補.json', { 読んだ範囲: part['読んだ範囲'], 目録: [] });
  put('束-2-シナリオ.json', { シナリオ: part['シナリオ'], 仮に決めた点: part['仮に決めた点'] });
  put('束-2-覆うべきもの.json', { 覆うべきもの: part['覆うべきもの'], 足りない箇所: part['足りない箇所'] });
  const r = run(2);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(r.stdout.trim(), 'utf8'));
  assert.equal(out['シナリオ'].length, part['シナリオ'].length);
  put('束-2-覆うべきもの.json', { 覆うべきもの: [], 足りない箇所: [] });
  const bad = run(2);
  assert.equal(bad.status, 1);
  assert.ok(bad.stderr.includes('key'));
});
test('結果のファイルがないとき終了コード 1、引数の誤りは終了コード 2', () => {
  assert.equal(run(9).status, 1);
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
