#!/usr/bin/env node
// 目的: shape-guard.mjs が、references/ の形のファイルに合う値を通し、型の違い、欄の抜け、書いていない欄、空の文字列、選択肢の外、配列の中の外れを、欄の場所と直し方を添えて外れとし、一時のファイルを残さないことを確かめる
// 引数: なし
// 読むもの: ../shape-guard.mjs、../../references/ の形のファイル
// 書くもの: 環境変数 TMPDIR の下の一時のファイル(shape-guard.mjs が作り、確かめたあとに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import test from 'node:test';
import { checkShape } from '../shape-guard.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('shape-guard', { skip: AJV_SKIP }, async () => {
// このテスト専用の一時フォルダを TMPDIR にして、並列に流れるほかのテストが作る一時のファイルを数えない
const own = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shape-guard-test-'));
process.env.TMPDIR = own;
const before = fs.readdirSync(own).length;
const link = { 上流の番号: 'a', 下流の番号: 'b', 上流の根拠のファイル: 'u.md', 上流の根拠の行: 1, 上流の根拠の引用: 'c', 下流の根拠のファイル: 'd.md', 下流の根拠の行: 2, 下流の根拠の引用: 'c' };
const ok = { 組の番号: 1, つながりの案: [link], 下流なしの案: [], 上流なしの案: [], 案なしの番号の一覧: [], 決まらない問い: [] };
assert.deepEqual(checkShape('つながりの案', ok), []);
assert.match(checkShape('つながりの案', { ...ok, 組の番号: '1' }).join(), /\/組の番号: 値の型が integer でない/);
assert.match(checkShape('つながりの案', { ...ok, つながりの案: [{ ...link, 下流の番号: undefined }] }).join(), /下流の番号: 必須の欄がない/);
assert.match(checkShape('つながりの案', { ...ok, 理由: 'x' }).join(), /\/理由: 形にない欄がある/);
assert.match(checkShape('つながりの案', { ...ok, つながりの案: [{ ...link, 上流の根拠の引用: '' }] }).join(), /\/つながりの案\/0\/上流の根拠の引用: 文字列が 1 文字未満/);
assert.match(checkShape('つながりの案', { ...ok, つながりの案: [{ ...link, 上流の根拠の行: 0 }] }).join(), /\/つながりの案\/0\/上流の根拠の行/);
assert.match(checkShape('つながりの案', { ...ok, 決まらない問い: [{ 番号: 'a', 問い: '問い 4', 答え: '決まらない' }] }).join(), /決まらない問い\/0\/問い: 値が/);
assert.match(checkShape('つながりの案', null).join(), /値の型が object でない/);
assert.deepEqual(checkShape('承認の候補の一覧', { 候補: [], 聞き方: 'なし', 初回で多いか: 'いいえ' }), []);
assert.match(checkShape('承認の候補の一覧', { 候補: [], 聞き方: 'ほか', 初回で多いか: 'いいえ' }).join(), /聞き方: 値が/);
assert.deepEqual(checkShape('組の一覧', { 組の一覧: [{ 組の番号: 1, 候補の番号の範囲: '1', 候補の番号: [1], 質問の文: 'q' }] }), []);
assert.match(checkShape('組の一覧', { 組の一覧: [] }).join(), /配列の要素が 1 件未満/);
const rec = { 組の番号: 1, 機能: 'f', 上流の工程: '要件', 下流の工程: '基本設計', 上流の記載: [{ 番号: 'REQ-0001', 場所: 'a.md 1 行', 文: 'x' }], 下流の記載: [] };
assert.deepEqual(checkShape('組の記載', rec), []);
assert.match(checkShape('組の記載', { ...rec, 上流の記載: [{ 番号: 'REQ-0001', 場所: '', 文: 'x' }] }).join(), /上流の記載\/0\/場所: 文字列が 1 文字未満/);
const after = fs.readdirSync(own).length;
assert.equal(after, before, '一時のファイルを残さない');
assert.throws(() => checkShape('ない形', ok), /ENOENT|形の確かめを行えない/);
fs.rmSync(own, { recursive: true, force: true });
console.log('shape-guard.test.mjs: すべて合格');
});
