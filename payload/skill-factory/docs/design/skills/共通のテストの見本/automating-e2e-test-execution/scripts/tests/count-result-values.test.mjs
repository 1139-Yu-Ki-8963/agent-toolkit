#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/結果の件数.sql が、結果入りのテストケースの JSON の、欄「結果」の値ごとの行の数と「- 結果の件数: …」の行を出し、実行前のままの行と値の外の行を 1、呼び出しの誤りと読めない JSON を 2 で断るかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/まとめ.sql/結果の件数.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'count-result-values-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared/書き出す.mjs'), path.join(scripts, '決まり/まとめ.sql/結果の件数.sql'), ...a.map((x) => `元:=${x}`)], { encoding: 'utf8' });
const write = (values) => {
  const f = path.join(tmp, `r-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(f, JSON.stringify({ 工程: '結合', テストケース: values.map((v, i) => ({ ID: `TC-00${i + 1}`, 結果: { 結果: v } })) }));
  return f;
};
// 中止のときの「理由: 」と「ユーザーが次にすること: 」の連続する 2 行を見分ける
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('値ごとの行の数と、終わりの条件の結果の行「- 結果の件数: …」を出す', () => {
  const r = run(write(['合格', '合格', '不合格', '保留', '保留', '保留']));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), ['合格: 2 件', '不合格: 1 件', '保留: 3 件', '- 結果の件数: 合格 2 件、不合格(アプリの不具合の候補) 1 件、保留 3 件']);
});

test('0 行でも数えられ、ID と数のほかの字を出さない', () => {
  const r = run(write([]));
  assert.equal(r.status, 0, r.stderr);
  // 0 行の入力で、合格、不合格、保留がどれも 0 件と出ることを確かめる
  assert.match(r.stdout, /- 結果の件数: 合格 0 件、不合格\(アプリの不具合の候補\) 0 件、保留 0 件/);
});

test('結果が「実行前」のままの行か、値の外の行があるときは 1 で、その行の ID を標準エラーに出し、2 行を出す', () => {
  const r = run(write(['合格', '実行前', 'はい']));
  assert.equal(r.status, 1);
  // 値の外の行が、ID と値を持って出ることを確かめる
  assert.match(r.stderr, /TC-002\("実行前"\)、TC-003\("はい"\)/);
  twoLines(r);
  // 合格 1 件が件数の行に出ることを確かめる
  assert.match(r.stdout, /- 結果の件数: 合格 1 件/);
});

test('呼び出しの誤りと、読めない JSON と、欄「テストケース」がない JSON は 2 で、2 行を出す', () => {
  for (const args of [[], ['a', 'b'], [path.join(tmp, 'ない.json')]]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
    twoLines(r);
  }
  const f = path.join(tmp, 'x.json');
  fs.writeFileSync(f, '{"工程":"結合"}');
  const r = run(f);
  assert.equal(r.status, 2);
  // 欄「テストケース」のない JSON が、配列の外れになることを確かめる
  assert.match(r.stderr, /欄「テストケース」の配列がない/);
  twoLines(r);
});
