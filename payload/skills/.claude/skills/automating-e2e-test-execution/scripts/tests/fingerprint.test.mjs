#!/usr/bin/env node
// 目的: fingerprint.mjs が、書き戻しのスクリプトと同じ値を作ることを確かめる
import assert from 'node:assert';
import test from 'node:test';
import { fingerprint } from '../fingerprint.mjs';

const FIXTURE = `# 単体のテストケース

- テストベース: docs/会員登録の仕様.md
- テスト環境:

| ID | 確かめること | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |
|---|---|---|---|---|---|---|
| TC-001 | 年齢 17 は、エラーになる | | | | | |
`;

test('指紋は、fixture の中身に対して決まった値になる', () => {
  assert.strictEqual(fingerprint(FIXTURE), '4eaf7404dac392e2');
  assert.strictEqual(fingerprint('﻿' + FIXTURE.replace(/\n/g, '\r\n')), '4eaf7404dac392e2');
});

test('結果の 5 列と、テスト環境の行は、指紋を変えない', () => {
  const written = FIXTURE.replace('テスト環境:', 'テスト環境: chromium 120.0').replace('| | | | | |', '| 合格 | a | 2026-01-01 | x | y |');
  assert.strictEqual(fingerprint(written), '4eaf7404dac392e2');
  assert.notStrictEqual(fingerprint(FIXTURE.replace('17', '18')), '4eaf7404dac392e2');
});
