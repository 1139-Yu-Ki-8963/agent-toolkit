#!/usr/bin/env node
// 目的: pair-changed.mjs が、同じ文書の同じ見出しの道筋の中で、なくなった記載と新しく出た記載が 1 件ずつのときだけ組にし、1 件ずつでなく両方 1 件以上のときは見出しにし、片方が 0 件のときと仕様でない記載と番号を持つ記載は対象にしないかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pairChanged } from '../pair-changed.mjs';

const e = (キー, 見出しの道筋, 行, 余り = {}) => ({ キー, 工程: '基本設計', 文書: 'b.md', 見出しの道筋, 行, 仕様でない: false, ...余り });

// 1 件と 1 件は組になる
let r = pairChanged([e('K-a', '貸出', 3)], [e('K-b', '貸出', 3)]);
assert.deepEqual(r.組, [{ 旧キー: 'K-a', 新キー: 'K-b', 工程: '基本設計', 文書: 'b.md', 見出しの道筋: '貸出' }]);
assert.deepEqual(r.見出し, []);

// 2 件と 2 件は組にせず、見出しにする(行の順に並ぶ)
r = pairChanged([e('K-a2', '貸出', 9), e('K-a1', '貸出', 3)], [e('K-b2', '貸出', 9), e('K-b1', '貸出', 3)]);
assert.deepEqual(r.組, []);
assert.deepEqual(r.見出し, [{ 工程: '基本設計', 文書: 'b.md', 見出しの道筋: '貸出', 旧キー: ['K-a1', 'K-a2'], 新キー: ['K-b1', 'K-b2'] }]);

// 1 件と 2 件も、組にせず見出しにする(推測: どの記載も報告から落とさないため)
r = pairChanged([e('K-a', '貸出', 3)], [e('K-b1', '貸出', 3), e('K-b2', '貸出', 4)]);
assert.deepEqual(r.組, []);
assert.equal(r.見出し.length, 1);

// 片方が 0 件のとき、見出しの道筋が違うとき、文書が違うときは、組にも見出しにもしない
r = pairChanged([e('K-a', '貸出', 3)], []);
assert.deepEqual(r, { 組: [], 見出し: [] });
r = pairChanged([e('K-a', '貸出', 3)], [e('K-b', '返却', 3)]);
assert.deepEqual(r, { 組: [], 見出し: [] });
r = pairChanged([e('K-a', '貸出', 3)], [e('K-b', '貸出', 3, { 文書: 'c.md' })]);
assert.deepEqual(r, { 組: [], 見出し: [] });

// 番号を持つ記載(キーが K- で始まらない)と、仕様でない記載は対象にしない
r = pairChanged([e('B-01', '貸出', 3)], [e('K-b', '貸出', 3)]);
assert.deepEqual(r, { 組: [], 見出し: [] });
r = pairChanged([e('K-a', '改訂履歴', 3, { 仕様でない: true })], [e('K-b', '改訂履歴', 3, { 仕様でない: true })]);
assert.deepEqual(r, { 組: [], 見出し: [] });

// 同じ入力は、入力の並びに依らず同じ結果になる
const a = [e('K-a', 'X', 1), e('K-c', 'Y', 1)];
const b = [e('K-b', 'X', 1), e('K-d', 'Y', 1)];
assert.deepEqual(pairChanged(a, b), pairChanged([...a].reverse(), [...b].reverse()));

// 直接実行は 2
assert.equal(spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'pair-changed.mjs')]).status, 2);
console.log('pair-changed.test.mjs: すべて合格');
