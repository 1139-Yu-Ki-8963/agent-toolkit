#!/usr/bin/env node
// 目的: read-test-plan.mjs が、見本のテスト計画書から、スキルを流して確かめる行、スクリプトで確かめる行の番号、前提の状況の組と見る範囲、最初に流すケース、テスト対象のスキルの SKILL.md のパスを取り出して全文の写しを書くことと、要る章がないとき、スキルを流して確かめる行が 0 行のとき、最初に流すケースの行が合わないとき、読めないときに、中止の 2 行と終了コード 1 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の read-test-plan.mjs、tests/見本/テスト計画書.md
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
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-test-plan-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const sample = fs.readFileSync(path.join(here, '見本', 'テスト計画書.md'), 'utf8');
let n = 0;
const run = (text) => {
  const d = path.join(tmp, `case-${++n}`);
  fs.mkdirSync(d);
  const plan = path.join(d, 'plan.md');
  if (text !== null) fs.writeFileSync(plan, text);
  const r = spawnSync(process.execPath, [path.join(here, '..', 'read-test-plan.mjs'), plan, d], { encoding: 'utf8', cwd: d });
  return { r, d, json: () => JSON.parse(fs.readFileSync(path.join(d, '読んだテスト計画書.json'), 'utf8')) };
};

test('見本から取り出し、全文の写しを書く', () => {
  const { r, d, json } = run(sample);
  assert.equal(r.status, 0, r.stderr);
  const o = json();
  assert.deepEqual(o['スキルを流して確かめる行'].map((x) => x['番号']), ['3', '4', '5', '6', '7']);
  assert.deepEqual(o['スクリプトで確かめる行の番号'], ['1', '2']);
  assert.equal(o['最初に流すケース'], '3');
  assert.equal(o['テスト対象のスキルのフォルダ'], 'skills/summarizing-logs');
  assert.equal(o['テスト対象のスキルの SKILL.md'], `${d}/skills/summarizing-logs/SKILL.md`);
  assert.equal(o['シナリオテストの表の章'], 'ない');
  assert.deepEqual(o['前提の状況'].map((s) => [s['名前'], s['組'].map((g) => g['種類'])]), [['ログファイルがある', ['中身']], ['ログファイルが読めない', []]]);
  assert.equal(o['前提の状況'][0]['組'][0]['見る範囲'][0]['文'], '- 中身:');
  assert.equal(fs.readFileSync(path.join(d, '読んだテスト計画書.md'), 'utf8'), sample);
});

test('中身のコードブロックの中の「## 」の行で章を区切らず、「- 元のファイル:」の組も読む', () => {
  const text = sample.replace('2026-01-05 10:00:01 INFO 再接続した', '## 合否と中断の基準\n- 最初に流すケース: 4')
    .replace('- 状態: 読めない: logs/app.log', '- パス: a.md\n- 元のファイル: skills/x/a.md');
  const { r, json } = run(text);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(json()['最初に流すケース'], '3');
  assert.deepEqual(json()['前提の状況'][1]['組'].map((g) => [g['パス'], g['種類']]), [['a.md', '元のファイル']]);
});

test('要る章がないときと、スキルを流して確かめる行が 0 行のときは中止', () => {
  const r1 = run(sample.replace('## 前提の状況として置くファイルとコマンド', '## 別の章')).r;
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /^理由: テスト計画書に、章 前提の状況として置くファイルとコマンド がないか、確かめ方が「スキルを流して確かめる」のテストケースが 0 行である。\nユーザーが次にすること: designing-skill-test-cases でテスト計画書を作り直してから、もう一度実行する。/);
  const r2 = run(sample.replaceAll('スキルを流して確かめる |', 'スクリプトで確かめる |')).r;
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /章 なし がないか/);
});

test('最初に流すケースの行がないか、スキルを流して確かめる行の番号でないときは中止', () => {
  const r1 = run(sample.replace('- 最初に流すケース: 3\n', '')).r;
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /^理由: 最初に流すケース 行がない が、1 つのスキルを流して確かめるテストケースの番号でない。/);
  const r2 = run(sample.replace('- 最初に流すケース: 3', '- 最初に流すケース: 1')).r;
  assert.match(r2.stderr, /最初に流すケース 1 が/);
});

test('読めないときは中止し、引数がないときは 2', () => {
  const { r } = run(null);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /を読めない。\nユーザーが次にすること: テスト計画書のパスを確かめてから、もう一度実行する。/);
  assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'read-test-plan.mjs')]).status, 2);
});
