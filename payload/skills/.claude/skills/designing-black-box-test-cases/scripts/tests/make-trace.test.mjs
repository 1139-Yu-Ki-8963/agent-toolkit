#!/usr/bin/env node
// 目的: make-trace.mjs が、正しい入力でファイルの全部の行を節「トレーサビリティ」にし、壊れた入力では何も書かずに止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../make-trace.mjs
// 書くもの: OS の一時フォルダの下のフォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../make-trace.mjs', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'make-trace-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, typeof text === 'string' ? text : JSON.stringify(text)); return p; };
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', cwd: tmp });

put('仕様.md', ['# 返品', '', '上長が返品を承認する。', ''].join('\n'));
const scenario = put('シナリオ.json', { 節: { 読んだ範囲: { 見出しの分け方: [{ ファイル: '仕様.md', 見出し: '返品', 行の範囲: '1-3', 分け方: '範囲', 決め手になった文: '流れを書いている' }] } }, シナリオ: [] });
const rule = (line) => ({ ファイル: '仕様.md', 行: line, 扱い: '決まりを挙げた', 決まり: { 番号: '決-1', 文: '上長が返品を承認する' }, 挙げた人: '2 人', テストケース: ['TC-001'], 期待結果の導き方か理由: '承認済みになる' });

test('決まりの行がある入力は、全部の行を覆う節を書く', () => {
  const out = path.join(tmp, 'ok.json');
  const r = run(scenario, put('rules.json', { 行: [rule(3)] }), out);
  assert.equal(r.status, 0, r.stderr);
  const rows = JSON.parse(fs.readFileSync(out, 'utf8')).節.トレーサビリティ;
  assert.deepEqual(rows.map((x) => [x.開始行, x.終了行, x.扱い]), [[1, 1, '見出し'], [2, 2, '空の行'], [3, 3, '決まりを挙げた']]);
  assert.equal(rows[2].原文, '上長が返品を承認する。');
});

test('見出しの行を決まりにした入力は、終了コード 1 で、何も書かない', () => {
  const out = path.join(tmp, 'heading.json');
  const r = run(scenario, put('heading-rules.json', { 行: [rule(1)] }), out);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /見出しの行に、決まりの行がある/);
  assert.equal(fs.existsSync(out), false);
});

test('引数が足りないときは、終了コード 2 で、何も書かない', () => {
  const r = run(scenario);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /引数が/);
});

test('JSON でない決まりの行は、0 でない終了コードで、何も書かない', () => {
  const out = path.join(tmp, 'broken.json');
  const r = run(scenario, put('broken-rules.json', '{'), out);
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(out), false);
});
