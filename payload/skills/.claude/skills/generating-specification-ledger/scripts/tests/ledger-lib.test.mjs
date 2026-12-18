#!/usr/bin/env node
// 目的: ledger-lib.mjs の識別の作り方、--要件 などの引数の読み方、承認を待っている上流の記載の出し方、引用から記載の文への直し方を確かめる
// 引数: なし
// 読むもの: tests/loan-sample/、tests/make-sample-input/、references/ の形のファイルとつながりの一覧
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(試験の作業のフォルダと、確かめのときの ledger-cfg-。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sh } from './test-helper.mjs';
import { approvalId, linkId, noDownId, noUpId, parseDocArgs, quoteToText, waitingUpstream } from '../ledger-lib.mjs';

test('ledger-lib', () => {
  assert.match(linkId('R-01', 'B-01'), /^[0-9a-f]{16}$/);
  assert.notEqual(linkId('R-01', 'B-01'), linkId('B-01', 'R-01'));
  assert.notEqual(approvalId('つながり', 'a', 'b', 'x', 'y'), approvalId('下流に無い', 'a', 'b', 'x', 'y'));
  assert.notEqual(noDownId('a', 'x'), noDownId('a', 'y'));
  const p = parseDocArgs(['--要件', 'a/', '--要件', 'b', '--詳細設計', 'c', 'x']);
  assert.deepEqual(p, { docs: { 要件: ['a', 'b'], 基本設計: [], 詳細設計: ['c'] }, rest: ['x'] });
  assert.equal(quoteToText('| **R-01** | 本 | 備考 |'), 'R-01** | 本 | 備考');
  const e = (キー, 工程, fp = 'f') => ({ キー, 工程, 中身の指紋: fp });
  const entries = [e('R-1', '要件'), e('R-2', '要件'), e('B-1', '基本設計'), e('P-1', '詳細設計')];
  const links = [{ 上流のキー: 'R-1', 下流のキー: 'B-1' }];
  assert.deepEqual(waitingUpstream(entries, links, []).map((x) => x.キー), ['R-2', 'B-1']);
  assert.deepEqual(waitingUpstream(entries, links, [{ 上流のキー: 'R-2', 上流の指紋: 'f' }]).map((x) => x.キー), ['B-1']);
  assert.deepEqual(waitingUpstream(entries, links, [{ 上流のキー: 'R-2', 上流の指紋: 'g' }]).map((x) => x.キー), ['R-2', 'B-1'], '指紋が違う承認は使わない');
  // 欄「仕様でない」が true の記載は、承認を待つ記載に入れない
  assert.deepEqual(waitingUpstream([...entries, { ...e('R-3', '要件'), 仕様でない: true }], links, []).map((x) => x.キー), ['R-2', 'B-1']);
  assert.notEqual(noUpId('a', 'x'), noDownId('a', 'x'));
  assert.notEqual(approvalId('上流に無い', null, 'a', null, 'x'), approvalId('下流に無い', 'a', null, 'x', null));
  assert.equal(sh('ledger-lib.mjs').status, 2);
});
