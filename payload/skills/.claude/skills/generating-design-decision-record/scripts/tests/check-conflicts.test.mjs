#!/usr/bin/env node
// 目的: check-conflicts.mjs が、食い違う組の 2 つの文が規則になった文にあるかと形を確かめ、決めた終了コードを返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-conflicts.mjs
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-conflicts.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-conflicts-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

test('規則になった 2 つの文の組は通り、規則でない文と同じ組と空の理由は外れる', { skip: AJV_SKIP }, () => {
  const c = (番号, 案) => ({ 番号, text: `文${番号}`, 案 });
  fs.writeFileSync(path.join(D, '振り分け-1.json'), JSON.stringify({ 文: [c(1, '規則: Colors'), c(2, '規則: Colors'), c(3, '保留')] }));
  const run = (組) => { fs.writeFileSync(path.join(D, '食い違い.json'), JSON.stringify({ 組 })); return spawnSync(process.execPath, [script, D], { encoding: 'utf8' }); };
  assert.equal(run([{ 文: ['1:1', '1:2'], 理由: '色が違う' }]).status, 0);
  assert.equal(run([]).status, 0);
  assert.match(run([{ 文: ['1:1', '1:3'], 理由: 'x' }]).stderr, /1:3 が、表で規則になった文にない/);
  assert.match(run([{ 文: ['1:1', '1:2'], 理由: 'x' }, { 文: ['1:2', '1:1'], 理由: 'x' }]).stderr, /前の組と同じ/);
  assert.equal(run([{ 文: ['1:1', '1:2'], 理由: '' }]).status, 1);
  fs.rmSync(path.join(D, '食い違い.json'));
  assert.equal(spawnSync(process.execPath, [script, D]).status, 2);
});

test('形のファイルに合わない食い違い.json は、規則の確かめの前に終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  fs.writeFileSync(path.join(D, '振り分け-1.json'), JSON.stringify({ 文: [{ 番号: 1, text: '文1', 案: '規則: Colors' }, { 番号: 2, text: '文2', 案: '規則: Colors' }] }));
  const run = (body) => { fs.writeFileSync(path.join(D, '食い違い.json'), JSON.stringify(body)); return spawnSync(process.execPath, [script, D], { encoding: 'utf8' }); };
  assert.match(run({}).stderr, /\/組: 必須の欄がない/);
  assert.match(run({ 組: 'x' }).stderr, /\/組: 値の型が array でない/);
  assert.match(run({ 組: [{ 文: ['1:1'], 理由: 'x' }] }).stderr, /\/組\/0\/文: 配列の要素が 2 件未満/);
  assert.match(run({ 組: [{ 文: ['1:1', '1:2'] }] }).stderr, /\/組\/0\/理由: 必須の欄がない/);
  assert.match(run({ 組: [{ 文: ['1:1', 'あ'], 理由: 'x' }] }).stderr, /\/組\/0\/文\/1: 値が正規表現/);
  assert.match(run({ 組: [], 余り: 1 }).stderr, /\/余り: 形にない欄がある/);
  assert.equal(run({ 組: [{ 文: ['1:1', '1:1'], 理由: 'x' }] }).status, 1);
});
