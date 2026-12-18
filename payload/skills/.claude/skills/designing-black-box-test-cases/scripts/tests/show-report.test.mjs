#!/usr/bin/env node
// 目的: show-report.mjs が、見本の JSON から、チャットの報告の文面を、決まった行の順と件数で出すかを確かめる
// 引数: なし
// 読むもの: ../show-report.mjs、見本の JSON/テストケース-単体.json、見本の JSON/テストケース-結果-単体.json
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'show-report.mjs');
const first = path.join(here, '見本の JSON', 'テストケース-単体.json');
const second = path.join(here, '見本の JSON', 'テストケース-結果-単体.json');
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('1 回目の報告は、13 行の見出しの行と、「なし(この工程の 1 回目)」の 3 行を持つ', () => {
  const r = run(first, 'a.html', '問題なし: 例');
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trimEnd().split('\n');
  assert.equal(lines[0], 'テストケースを作りました');
  assert.equal(lines.length, 14);
  assert.ok(lines[3].startsWith('- 網羅: 確かめている 3 件、確かめていない 1 件、全 4 件('));
  assert.ok(lines[4].startsWith('- 前の回との差: なし(この工程の 1 回目)。調べた候補: 依頼の文面で指定した'));
  assert.equal(lines[5], '- テストケースの前の回との差: なし(この工程の 1 回目)');
  assert.equal(lines[6], '- 前の回と分け方が変わった見出し: なし(この工程の 1 回目)');
  assert.ok(lines[7].includes('欠落 2 件、矛盾 0 件、曖昧 0 件'));
  assert.equal(lines[13], '- どの候補にも入らなかった見出し: なし');
});
test('--prev があるときは、前の回との差の件数を出し、変更なしと補足は引数のときだけ添える', () => {
  const r = run(second, 'a.html', '問題なし: 例', '--prev', first, '--json-unchanged', '--html-unchanged', '--note', '(補足の文)');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('増えた指摘 2 件(指摘-1、指摘-2)、残った指摘 0 件。仮に決めた点 4 件 → 4 件。調べた候補: 依頼の文面で指定した(補足の文)'));
  assert.ok(r.stdout.includes('- テストケースの前の回との差: 追加した 0 件(なし)、消した 0 件(なし)'));
  assert.ok(r.stdout.includes('テスト仕様書の HTML: a.html(変更なし)(問題なし: 例)'));
  assert.ok(r.stdout.includes('(変更なし)\n'));
});
test('引数の誤りと読めない JSON は、終了コード 2 と「理由:」「ユーザーが次にすること:」の 2 行になる', () => {
  for (const a of [[], [first, 'a.html'], ['ない.json', 'a.html', 'x']]) {
    const r = run(...a);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  }
});
