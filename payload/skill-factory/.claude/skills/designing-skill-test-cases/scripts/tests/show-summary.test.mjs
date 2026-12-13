#!/usr/bin/env node
// 目的: show-summary.mjs が、見本のテスト計画書からテスト計画書の要点の表示の 5 行を出し、テスト計画書を読めないときに中止の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-summary.mjs、scripts/tests/見本/テスト計画書の下書き.md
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-summary-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'show-summary.mjs'), ...a], { encoding: 'utf8' });
const sample = path.join(here, '見本');
let count = 0;
// 見本の結果のファイルを、新しい一時フォルダに写す。change は、ファイルの名前ごとに中身を変える関数
const copy = (change = {}) => {
  const d = path.join(tmp, `case-${++count}`);
  fs.mkdirSync(d);
  for (const n of fs.readdirSync(sample)) {
    const text = fs.readFileSync(path.join(sample, n), 'utf8');
    const f = change[n];
    fs.writeFileSync(path.join(d, n), f ? (n.endsWith('.json') ? JSON.stringify(f(JSON.parse(text)), null, 2) : f(text)) : text);
  }
  return d;
};
test('見本のテスト計画書から、要点の 5 行を出す', () => {
  const out = path.join(tmp, 'out');
  fs.mkdirSync(out);
  fs.copyFileSync(path.join(sample, 'テスト計画書の下書き.md'), path.join(out, 'テスト計画書.md'));
  const r = run(out);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, [
    '**テスト計画書の要点**',
    '- 1. テスト観点: 9 件(分類 7 つ)',
    '- 2. テストケース: 7 件(スクリプトで確かめる 2 件、スキルを流して確かめる 5 件)',
    '- 3. 網羅の証明: 対象 6 のうち、ケースあり 6、実行環境で作れない 0、未対応 0',
    `- 全文: ${out}/テスト計画書.md`,
  ].join('\n') + '\n');
});

test('前提の状況のコードブロックの中の結論の形の行と表は、数えない', () => {
  const out = path.join(tmp, 'fenced');
  fs.mkdirSync(out);
  const text = fs.readFileSync(path.join(sample, 'テスト計画書の下書き.md'), 'utf8').replace('- 中身:\n\n```\n', '- 中身:\n\n```\n## テストケースの一覧\n| 番号 | 確かめ方 |\n|---|---|\n| 9 | スクリプトで確かめる |\n対象 1 のうち、ケースあり 0、実行環境で作れない 0、未対応 1\n');
  fs.writeFileSync(path.join(out, 'テスト計画書.md'), text);
  const r = run(out);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /- 2\. テストケース: 7 件\(スクリプトで確かめる 2 件/);
  assert.match(r.stdout, /- 3\. 網羅の証明: 対象 6 のうち、ケースあり 6、実行環境で作れない 0、未対応 0\n/);
});

test('テスト計画書がないときは、終了コード 1 と中止の 2 行', () => {
  const r = run(path.join(tmp, 'none'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*テスト計画書\.md を読めない。\nユーザーが次にすること: /);
});

test('引数がないと終了コード 2', () => assert.equal(run().status, 2));
