#!/usr/bin/env node
// 目的: write-choice.mjs が、ユーザーの答えの文を 1 字も変えずに受け、入れる候補の番号を読んで承認を 部品の候補の選択.json に追記し、読めない答えと候補にない番号を終了コード 1 で返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-choice.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const list = path.join(tmp, '確かめた部品の候補.json');
fs.writeFileSync(list, JSON.stringify({ 候補: [1, 2, 3].map((n) => ({ 番号: n, 名前: `div.c${n}`, ファイル: 'a.js', 行: n, 引用: `x${n}`, 部品と見た理由: '理由' })), 外した候補: [] }));
const results = path.join(tmp, 'r');
fs.mkdirSync(results);
const run = (...a) => spawnSync(process.execPath, [path.join(HERE, '..', 'write-choice.mjs'), list, results, ...a], { encoding: 'utf8' });
const saved = () => JSON.parse(fs.readFileSync(path.join(results, '部品の候補の選択.json'), 'utf8')).承認;

test('「1,3」の答えから、番号 1 と 3 の承認を書く', { skip: AJV_SKIP }, () => {
  const r = run('1,3');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 入れる候補の番号: [1, 3] });
  assert.deepEqual(saved().at(-1).入れる.map((x) => x.番号), [1, 3]);
  assert.match(saved().at(-1).一覧の版, /^[0-9a-f]{64}$/);
});

test('「すべて」と「1 件も入れない」の答えを読み、承認を追記する(前の承認を消さない)', { skip: AJV_SKIP }, () => {
  assert.equal(run('候補をすべて入れる(推奨)').status, 0);
  assert.equal(run('1 件も入れない').status, 0);
  const a = saved();
  assert.deepEqual(a.map((x) => x.入れる.length), [2, 3, 0]);
});

test('選択肢の名前をつないだ答え(「候補 1、候補 3」「すべての候補を入れる(推奨)」)から番号を読む', { skip: AJV_SKIP }, () => {
  assert.deepEqual(JSON.parse(run('候補 1、候補 3').stdout), { 入れる候補の番号: [1, 3] });
  assert.deepEqual(JSON.parse(run('候補 2').stdout), { 入れる候補の番号: [2] });
  assert.deepEqual(JSON.parse(run('すべての候補を入れる(推奨)').stdout), { 入れる候補の番号: [1, 2, 3] });
  assert.deepEqual(JSON.parse(run('番号付きの一覧への答え: 2,3').stdout), { 入れる候補の番号: [2, 3] });
});

test('読めない答えと候補にない番号は、終了コード 1 と標準エラーの 2 行で、承認を書かない', { skip: AJV_SKIP }, () => {
  const before = fs.readFileSync(path.join(results, '部品の候補の選択.json'), 'utf8');
  for (const bad of ['一部だけ入れる', '9']) {
    const r = run(bad);
    assert.equal(r.status, 1, bad);
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  }
  assert.equal(fs.readFileSync(path.join(results, '部品の候補の選択.json'), 'utf8'), before);
});

test('引数が足りないときは、終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'write-choice.mjs')]).status, 2);
});
