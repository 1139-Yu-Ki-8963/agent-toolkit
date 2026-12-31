#!/usr/bin/env node
// 目的: shape-guard.mjs が、references/ の形のファイルに合う値を通し、型の違い、欄の抜け、書いていない欄、空の文字列、選択肢の外、配列の中の外れを、欄の場所と直し方を添えて外れとし、一時のファイルを残さないことを確かめる
// 引数: なし
// 読むもの: ../shape-guard.mjs、../../references/ の形のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダと、その中の 組の記載.json と、shape-guard.mjs が作る一時のファイル(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import test from 'node:test';
import { checkShape, writeShaped } from '../../../共通/scripts/台帳の部品.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('shape-guard', { skip: AJV_SKIP }, async () => {
// このテスト専用の一時フォルダを TMPDIR にして、並列に流れるほかのテストが作る一時のファイルを数えない
const own = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shape-guard-test-'));
process.env.TMPDIR = own;
const before = fs.readdirSync(own).length;
const link = { 上流の番号: 'REQ-0001', 下流の番号: 'b', 上流の根拠のファイル: 'u.md', 上流の根拠の行: 1, 上流の根拠の引用: 'c', 下流の根拠のファイル: 'd.md', 下流の根拠の行: 2, 下流の根拠の引用: 'c' };
const ok = { 組の番号: 1, つながりの案: [link], 決まらない問い: [] };
assert.deepEqual(checkShape('つながりの案', ok), []);
// 外れの内容だけでなく、外れた欄の場所(/ で区切る)まで確かめるため、/ に \ を付けて文字として合わせる
assert.match(checkShape('つながりの案', { ...ok, 組の番号: '1' }).join(), /\/組の番号: 値の型が integer でない/);
assert.match(checkShape('つながりの案', { ...ok, つながりの案: [{ ...link, 下流の番号: undefined }] }).join(), /下流の番号: 必須の欄がない/);
// 外れた欄の場所(/ で区切る)まで確かめるため、/ に \ を付けて文字として合わせる
assert.match(checkShape('つながりの案', { ...ok, 理由: 'x' }).join(), /\/理由: 形にない欄がある/);
assert.match(checkShape('つながりの案', { ...ok, つながりの案: [{ ...link, 上流の根拠の引用: '' }] }).join(), /\/つながりの案\/0\/上流の根拠の引用: 文字列が 1 文字未満/);
assert.match(checkShape('つながりの案', { ...ok, つながりの案: [{ ...link, 上流の根拠の行: 0 }] }).join(), /\/つながりの案\/0\/上流の根拠の行/);
assert.match(checkShape('つながりの案', { ...ok, 決まらない問い: [{ 番号: 'a', 問い: '問い 4', 答え: '決まらない' }] }).join(), /決まらない問い\/0\/問い: 値が/);
assert.match(checkShape('つながりの案', null).join(), /値の型が object でない.*直し方: /, '外れの文が、直し方を持つ');
assert.deepEqual(checkShape('承認の候補の一覧', { 候補: [], 聞き方: 'なし', 初回で多いか: 'いいえ' }), []);
assert.match(checkShape('承認の候補の一覧', { 候補: [], 聞き方: 'ほか', 初回で多いか: 'いいえ' }).join(), /聞き方: 値が/);
assert.deepEqual(checkShape('組の一覧', { 組の一覧: [{ 組の番号: 1, 候補の番号の範囲: '1', 候補の番号: [1], 質問の文: 'q' }] }), []);
assert.match(checkShape('組の一覧', { 組の一覧: [] }).join(), /配列の要素が 1 件未満/);
const rec = { 組の番号: 1, 機能: 'f', 上流の工程: '要件', 下流の工程: '基本設計', 上流の記載: [{ 番号: 'REQ-0001', 場所: 'a.md 1 行', 文: 'x' }], 下流の記載: [], 番号の一覧: ['REQ-0001'] };
assert.deepEqual(checkShape('組の記載', rec), []);
// 外れた欄の場所(/ で区切る)まで確かめるため、/ に \ を付けて文字として合わせる
assert.match(checkShape('組の記載', { ...rec, 上流の記載: [{ 番号: 'REQ-0001', 場所: '', 文: 'x' }] }).join(), /上流の記載\/0\/場所: 文字列が 1 文字未満/);
// writeShaped は、値をファイルに書き、書いたファイルの中身を確かめる
const target = path.join(own, '組の記載.json');
assert.deepEqual(writeShaped('組の記載', target, rec), []);
assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), rec);
assert.deepEqual(writeShaped('組の記載', target, { ...rec, 番号の一覧: undefined }).length, 1, '書いたファイルに必須の欄がないときは、外れを 1 件返す');
fs.rmSync(target);
const after = fs.readdirSync(own).length;
assert.equal(after, before, '一時のファイルを残さない');
// 形のファイルを読む誤りと、確かめのスクリプトの誤りの、どちらで止まっても合格とするため、| で並べる
assert.throws(() => checkShape('ない形', ok), /ENOENT|形の確かめを行えない/);
fs.rmSync(own, { recursive: true, force: true });
console.log('shape-guard.test.mjs: すべて合格');
});
