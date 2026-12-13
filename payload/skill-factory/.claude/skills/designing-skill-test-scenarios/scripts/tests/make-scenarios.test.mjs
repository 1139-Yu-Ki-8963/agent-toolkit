#!/usr/bin/env node
// 目的: make-scenarios.mjs が、4 つの列が一字一句同じ行を 1 つのシナリオにまとめ、含むケースを小さい順に並べ、シナリオが使う前提の状況の「- 中身:」の組だけを見る組にすることと、見出しにない前提の状況があるときに、中止の 2 行と終了コード 1 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-scenarios.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-scenarios-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const row = (番号, 前提の状況, 依頼の文, 実行の回数 = '1') => ({ 番号, 前提の状況, 依頼の文, 回答: 'なし', 実行の回数 });
const setups = [
  { 名前: 'A', 組: [{ パス: 'a', 種類: '中身', 行: 10, 見る範囲: [{ 行: 10, 文: '- 中身:' }] }, { パス: 'b', 種類: '元のファイル', 行: 12, 見る範囲: [] }] },
  { 名前: '使わない', 組: [{ パス: 'c', 種類: '中身', 行: 20, 見る範囲: [] }] },
];
let n = 0;
const run = (rows) => {
  const d = path.join(tmp, `case-${++n}`);
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, '読んだテスト計画書.json'), JSON.stringify({ スキルを流して確かめる行: rows, 前提の状況: setups }));
  const r = spawnSync(process.execPath, [path.join(here, '..', 'make-scenarios.mjs'), d], { encoding: 'utf8' });
  return { r, out: () => JSON.parse(fs.readFileSync(path.join(d, 'シナリオの一覧.json'), 'utf8')) };
};

test('4 つの列が同じ行をまとめ、使う前提の状況の中身の組だけを見る', () => {
  const { r, out } = run([row('10', 'A', 'x'), row('3', 'なし', 'y'), row('9', 'A', 'x'), row('4', 'A', 'x', '2')]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out()['シナリオの一覧'].map((s) => [s['含むケース'], s['実行の回数']]), [[['9', '10'], '1'], [['3'], '1'], [['4'], '2']]);
  assert.deepEqual(out()['見る中身の組'].map((g) => [g['前提の状況'], g['パス'], g['行']]), [['A', 'a', 10]]);
});

test('見出しにない前提の状況があるときは中止', () => {
  const { r } = run([row('3', 'B', 'x'), row('4', 'C', 'x'), row('5', 'B', 'y')]);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: 前提の状況 B、C の中身が、テスト計画書の章「前提の状況として置くファイルとコマンド」にない。\nユーザーが次にすること: designing-skill-test-cases でテスト計画書を作り直してから、もう一度実行する。\n');
});

test('引数がないときは 2', () => assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'make-scenarios.mjs')]).status, 2));
