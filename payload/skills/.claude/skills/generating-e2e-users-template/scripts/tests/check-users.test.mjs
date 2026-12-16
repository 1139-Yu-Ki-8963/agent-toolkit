#!/usr/bin/env node
// 目的: check-users.mjs の namesOf が、ID から users.env の名前を作り、同じ名前の 2 つ目から _2 を付けるかと、結果の JSON を読めないとき、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/check-users.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { namesOf } from '../check-users.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-users.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
assert.deepEqual(namesOf(['ten-a', 'ten_a', 'x']), ['TEN_A', 'TEN_A_2', 'X'], 'users.env の名前は ID から作り、同じ名前の 2 つ目から _2 を付ける');
assert.equal(run().status, 2, '引数がないときは 2');
assert.equal(run('--show', path.join(path.dirname(script), 'ない')).status, 2, '--show で一時フォルダの書く先.json を読めないときは 2');
console.log('check-users.test.mjs: すべて合格');
