#!/usr/bin/env node
// 目的: shape-guard.mjs が、references/検査の指摘.schema.json の形に合う検査の指摘(SARIF 2.1.0)を通し、型の違い、欄の抜け、書いていない欄、空の文字列、決まった値の外、番号の書式の違いを、欄の場所と直し方を添えて外れとし、一時のファイルを残さないことを確かめる
// 引数: なし
// 読むもの: ../shape-guard.mjs、../../references/検査の指摘.schema.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダと、その中に shape-guard.mjs が作る一時のファイル(どちらも終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import test from 'node:test';
import { checkShape } from '../../../共通/scripts/台帳の部品.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('shape-guard', { skip: AJV_SKIP }, async () => {
// このテスト専用の一時フォルダを TMPDIR にして、並列に流れるほかのテストが作る一時のファイルを数えない
const own = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'shape-guard-test-'));
process.env.TMPDIR = own;
const before = fs.readdirSync(own).length;
const rule = { id: 'spec-gap', name: 'spec-gap', shortDescription: { text: '仕様につながる記載がない' }, properties: { 種類: '抜け' } };
const result = {
  ruleId: 'spec-gap',
  level: 'error',
  message: { text: 'REQ-0001 につながる基本設計がない' },
  locations: [{ physicalLocation: { artifactLocation: { uri: 'docs/要件/貸出.md' }, region: { startLine: 7, snippet: { text: '会員は本を借りられる' } } } }],
  partialFingerprints: { 'fileQuote/v1': 'fileQuote/v1:0123456789abcdef0123456789abcdef', 'fileQuoteTarget/v1': 'fedcba9876543210' },
  baselineState: 'new',
  properties: { 番号: 'F001' },
};
const sarif = (results) => ({ version: '2.1.0', runs: [{ tool: { driver: { name: 'reconciling-specification-layers', rules: [rule] } }, results }] });
const withResult = (patch) => sarif([{ ...result, ...patch }]);
assert.deepEqual(checkShape('検査の指摘', sarif([])), [], '抜けとずれが 0 件でも合う');
assert.deepEqual(checkShape('検査の指摘', sarif([result])), []);
assert.deepEqual(checkShape('検査の指摘', sarif([{ ...result, locations: [], baselineState: 'absent' }])), [], '場所を持たない absent の結果も合う');
assert.ok(checkShape('検査の指摘', sarif([{ ...result, properties: undefined }])).join().includes('properties: 必須の欄がない'), checkShape('検査の指摘', sarif([{ ...result, properties: undefined }])).join());
assert.ok(checkShape('検査の指摘', { ...sarif([]), version: '2.0.0' }).join().includes('/version: '), checkShape('検査の指摘', { ...sarif([]), version: '2.0.0' }).join());
assert.ok(checkShape('検査の指摘', { version: '2.1.0' }).join().includes('runs: 必須の欄がない'), checkShape('検査の指摘', { version: '2.1.0' }).join());
assert.ok(checkShape('検査の指摘', null).join().includes('値の型が object でない'), checkShape('検査の指摘', null).join());
assert.ok(checkShape('検査の指摘', { ...sarif([]), extra: 1 }).join().includes('/extra: 形にない欄がある'), checkShape('検査の指摘', { ...sarif([]), extra: 1 }).join());
assert.ok(checkShape('検査の指摘', withResult({ level: 'fatal' })).join().includes('results/0/level: 値が'), checkShape('検査の指摘', withResult({ level: 'fatal' })).join());
assert.ok(checkShape('検査の指摘', withResult({ ruleId: 'spec-x' })).join().includes('results/0/ruleId: 値が'), checkShape('検査の指摘', withResult({ ruleId: 'spec-x' })).join());
assert.ok(checkShape('検査の指摘', withResult({ baselineState: 'old' })).join().includes('results/0/baselineState: 値が'), checkShape('検査の指摘', withResult({ baselineState: 'old' })).join());
assert.ok(checkShape('検査の指摘', withResult({ message: { text: '' } })).join().includes('message/text: 文字列が 1 文字未満'), checkShape('検査の指摘', withResult({ message: { text: '' } })).join());
assert.ok(checkShape('検査の指摘', withResult({ properties: { 番号: 'F1' } })).join().includes('properties/番号: '), checkShape('検査の指摘', withResult({ properties: { 番号: 'F1' } })).join());
assert.ok(checkShape('検査の指摘', withResult({ partialFingerprints: { 'fileQuote/v1': 'xyz', 'fileQuoteTarget/v1': 'fedcba9876543210' } })).join().includes('fileQuote~1v1: '), checkShape('検査の指摘', withResult({ partialFingerprints: { 'fileQuote/v1': 'xyz', 'fileQuoteTarget/v1': 'fedcba9876543210' } })).join());
assert.ok(checkShape('検査の指摘', withResult({ partialFingerprints: { 'fileQuote/v1': '0123456789abcdef' } })).join().includes('fileQuoteTarget~1v1: 必須の欄がない'), checkShape('検査の指摘', withResult({ partialFingerprints: { 'fileQuote/v1': '0123456789abcdef' } })).join());
assert.ok(checkShape('検査の指摘', withResult({ locations: [{ physicalLocation: { artifactLocation: { uri: 'a.md' }, region: { startLine: 0 } } }] })).join().includes('startLine: '), checkShape('検査の指摘', withResult({ locations: [{ physicalLocation: { artifactLocation: { uri: 'a.md' }, region: { startLine: 0 } } }] })).join());
const noRule = withResult({});
delete noRule.runs[0].results[0].message;
assert.ok(checkShape('検査の指摘', noRule).join().includes('results/0/message: 必須の欄がない'), checkShape('検査の指摘', noRule).join());
const after = fs.readdirSync(own).length;
assert.equal(after, before, '一時のファイルを残さない');
assert.throws(() => checkShape('ない形', sarif([])), (e) => e.code === 1 && e.reason.startsWith('形の確かめを行えない(形のファイル ') && e.reason.includes('ない形.schema.json を読めない'));
fs.rmSync(own, { recursive: true, force: true });
console.log('shape-guard.test.mjs: すべて合格');
});
