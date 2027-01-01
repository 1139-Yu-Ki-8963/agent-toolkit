#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/組み合わせの表.sql のテスト。
// 引数: なし
// 読むもの: ../決まり/まとめ.sql/組み合わせの表.sql
// 書くもの: 一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて成功。0 でないときは失敗
// 流し方: node scripts/tests/make-pairwise-table.test.js
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
// 因子と水準の JSON の字は 元:= で、ファイルは 入力= で渡す
const values = args => (args[0] === '--input-file' ? ['入力=' + args[1]] : args.map(a => '元:=' + a));
const run = (...args) => spawnSync(process.execPath, [SCRIPT, '決まり/まとめ.sql/組み合わせの表.sql', ...values(args)], { encoding: 'utf8' });
const rowsOf = out => out.split('\n').filter(l => /^\| \d+ \|/.test(l)).map(l => l.split('|').slice(2, -1).map(s => s.trim()));
let n = 0;
function test(name, fn) { fn(); n++; console.log('成功: ' + name); }

// 表の行が、2 つの因子の値の組のすべてを覆うかを、スクリプトとは別に数える
function covers(params, rows) {
  const names = Object.keys(params);
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++)
    for (const a of params[names[i]]) for (const b of params[names[j]])
      if (!rows.some(r => r[i] === a && r[j] === b)) return false;
  return true;
}

test('3 × 2 × 2 × 3 の因子で、すべての組を覆う表を出し、終了コード 0 を返す', () => {
  const params = { ブラウザ: ['Chrome', 'Safari', 'Edge'], 端末: ['パソコン', 'スマートフォン'], 言語: ['日本語', '英語'], 支払: ['カード', 'コンビニ', '後払い'] };
  const r = run(JSON.stringify({ parameters: params }));
  assert.strictEqual(r.status, 0, r.stderr);
  const rows = rowsOf(r.stdout);
  assert.ok(covers(params, rows), '2 つの因子の値の組のすべてを覆う');
  assert.ok(rows.length < 36, 'すべての組み合わせ 36 件より少ない');
  assert.ok(r.stdout.includes('すべての 2 つの因子の値の組を、少なくとも 1 回覆っている。'));
});

test('水準の多い因子でも、すべての組を覆う', () => {
  const params = { a: ['1', '2', '3', '4', '5'], b: ['x', 'y', 'z'], c: ['p', 'q'], d: ['m', 'n', 'o', 'k'], e: ['u', 'v'] };
  const r = run(JSON.stringify({ parameters: params }));
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(covers(params, rowsOf(r.stdout)));
});

test('--input-file で JSON のファイルを読み、水準の中の | を \\| にする', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pairwise-'));
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  const f = path.join(dir, 'p.json');
  fs.writeFileSync(f, JSON.stringify({ parameters: { a: ['1|2', '3'], b: ['x', 'y'] } }));
  const r = run('--input-file', f);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('1\\|2'));
});

test('入力の誤りは、終了コード 2 と「入力の誤り:」を返す', () => {
  for (const bad of [[], ['{'], ['{"parameters": {"a": ["1"]}}'], ['{"parameters": {"a": ["1", "1"], "b": ["x"]}}'], ['{"parameters": {"a": [1, "1"], "b": ["x"]}}'],['{"parameters": {"a": [], "b": ["x"]}}']]) {
    const r = run(...bad);
    assert.strictEqual(r.status, 2, JSON.stringify(bad));
    assert.ok(r.stderr.startsWith('入力の誤り:'), r.stderr);
  }
});

console.log(n + ' 件が成功');
