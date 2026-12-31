#!/usr/bin/env node
// 目的: common.mjs の部品(DESIGN.md の読み取り、引数の分け方、JSON の書き込み)が、決めた値を返すかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DESIGN_MD } from '../make-sample.mjs';
import { StopError, guardShape, parseArgs, parseDesignMd, writeJson, norm, nowStamp } from '../common.mjs';

test('parseDesignMd は、トークンと規則の塊と節ごとの最大の番号を読む', () => {
  const d = parseDesignMd(DESIGN_MD);
  assert.deepEqual(d.tokens, ['colors.primary', 'colors.text', 'rounded.sm', 'spacing.md', 'typography.body-md.fontFamily', 'typography.body-md.fontSize']);
  assert.equal(d.rules.length, 1);
  assert.equal(d.rules[0].見出し, 'Colors-01');
  assert.equal(d.rules[0].項目.重さ, '直す');
  assert.equal(d.rules[0].出典['文書の id'], 'S1');
  assert.equal(d.max.Colors, 1);
  assert.equal(d.max.Accessibility, 0);
});

test('parseDesignMd は、消した規則の見出しも最大の番号に数える', () => {
  const d = parseDesignMd('## Colors\n\n### Colors-01: (消した規則)\n\n### Colors-02: 文字の色は `colors.text` とする\n- 重さ: 直す\n');
  assert.equal(d.rules[0].消した, true);
  assert.equal(d.max.Colors, 2);
});

test('parseArgs は、位置の引数と、同じ名前の複数の値と、値のない引数を分ける', () => {
  const r = parseArgs(['a', '--ui', 'x', '--ui', 'y', '--lint', 'b'], ['lint']);
  assert.deepEqual(r.positional, ['a', 'b']);
  assert.deepEqual(r.named.ui, ['x', 'y']);
  assert.equal(r.named.lint, true);
});

test('writeJson は、中身が同じときに書かず、false を返す', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'common-test-'));
  try {
    const p = path.join(tmp, 'a', 'b.json');
    assert.equal(writeJson(p, { a: 1 }), true);
    assert.equal(fs.readFileSync(p, 'utf8'), '{\n  "a": 1\n}\n');
    assert.equal(writeJson(p, { a: 1 }), false);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('norm と nowStamp は、空白をそろえ、日時の形を返す', () => {
  assert.equal(norm('  a \n  b '), 'a b');
  assert.match(nowStamp(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
});

test('guardShape は、読めないファイルの理由と次にすることを、見出しを重ねずに渡す', () => {
  assert.throws(() => guardShape('仕分け結果', path.join(os.tmpdir(), 'ない.json')), (e) => e instanceof StopError && e.code === 2 && /読めない/.test(e.message) && !/理由:|ユーザーが次にすること/.test(e.message + e.fix));
});
