#!/usr/bin/env node
// 目的: count-result-values.mjs が、結果のファイルの列「結果(合格、不合格、保留)」の 5 つの値ごとの行の数と、終わりの条件の結果の行を出し、ほかの値の行と形の違うファイルを断るかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の count-result-values.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'count-result-values.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'count-result-values-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const file = (text) => { const p = path.join(tmp, `結果-${++n}.md`); fs.writeFileSync(p, text); return p; };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
// 例 1(注文の一覧と詳細)の結果のファイル。TC-002 の実際の結果は、パスワードになりうる字を持つ。
const head = '# 結合の結果\n\n- テストケース: /docs/テストケース-結合.md\n\n| ID | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|\n';
const row = (id, v, actual = '出た') => `| ${id} | ${v} | ${actual} | 2026-12-05 | e2e 1.2.3 | work/results/all-1 |`;
const ROWS = [
  row('TC-001', '合格'),
  row('TC-002', '不合格(アプリの不具合の候補)', '「Zq7#kd92」と出た'),
  row('TC-003', '保留(テストケースの修正の提案がある)'),
  row('TC-004', '保留(設計書への質問がある)'),
  row('TC-005', '保留(テストケースの修正の提案がある、設計書への質問がある)'),
  row('TC-006', '合格'),
];

test('5 つの値ごとの数と、保留を合わせた終わりの条件の結果の行を出し、終了コード 0 で終わる', () => {
  const r = run(file(`${head}${ROWS.join('\n')}\n`));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, [
    '合格: 2 件',
    '不合格(アプリの不具合の候補): 1 件',
    '保留(テストケースの修正の提案がある): 1 件',
    '保留(設計書への質問がある): 1 件',
    '保留(テストケースの修正の提案がある、設計書への質問がある): 1 件',
    '- 結果の件数: 合格 2 件、不合格(アプリの不具合の候補) 1 件、保留 3 件',
    '',
  ].join('\n'));
  assert.ok(!r.stdout.includes('Zq7#kd92'));
});

test('5 つの値のどれでもない値の行は、その ID を出して終了コード 1 で終わる', () => {
  const r = run(file(`${head}${[...ROWS, row('TC-007', '保留'), row('TC-008', '未実施')].join('\n')}\n`));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /- 結果の件数: 合格 2 件、不合格\(アプリの不具合の候補\) 1 件、保留 3 件/);
  assert.match(r.stderr, /5 つの値のどれでもない行: TC-007、TC-008。直し方: /);
  assert.match(r.stderr, /^理由: 結果のファイル `.+結果-\d+\.md` の列「結果\(合格、不合格、保留\)」の値ごとの行の数を数えられない\(.*TC-007、TC-008\)。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: 結果のファイル `.+結果-\d+\.md` の列「結果\(合格、不合格、保留\)」の値を確かめてから、もう一度依頼する。$/m);
});

test('終了コード 0 のときは、中止の 2 行を出さない', () => {
  const r = run(file(`${head}${ROWS.join('\n')}\n`));
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stderr, /^(理由|ユーザーが次にすること): /m);
});

test('表か列がないファイルと、ないファイルと、引数の誤りは、終了コード 2 で直し方を出す', () => {
  const noTable = run(file('# 結合の結果\n\n本文だけ。\n'));
  assert.equal(noTable.status, 2);
  assert.match(noTable.stderr, /表がない。直し方: /);
  const oldCol = run(file(`${head.replace('結果(合格、不合格、保留)', '結果(合格、不合格、未実施)')}${ROWS.join('\n')}\n`));
  assert.equal(oldCol.status, 2);
  assert.match(oldCol.stderr, /列「ID」か「結果\(合格、不合格、保留\)」がない/);
  assert.equal(run(path.join(tmp, 'ない.md')).status, 2);
  assert.equal(run().status, 2);
  // 終了コード 2 のときも、理由とユーザーが次にすることの 2 行を出す。
  for (const r of [noTable, oldCol, run(path.join(tmp, 'ない.md')), run()]) {
    assert.match(r.stderr, /^理由: 結果のファイル.*の値ごとの行の数を数えられない\(.+\)。$/m);
    assert.match(r.stderr, /^ユーザーが次にすること: .+/m);
  }
  assert.match(noTable.stderr, /^理由: .*\(.*表がない\)。$/m);
});
