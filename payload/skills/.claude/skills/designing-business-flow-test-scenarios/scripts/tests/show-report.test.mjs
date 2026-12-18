#!/usr/bin/env node
// 目的: show-report.mjs が、見本の JSON から、シナリオの件数、網羅の ○ と × と全件の数、足りない箇所と仮に決めた点の件数を数えた報告の文面を出すことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../show-report.mjs、受注の見本/シナリオ-結合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'show-report.mjs');
const json = path.join(here, '受注の見本', 'シナリオ-結合.json');
test('見本の JSON から、9 行の報告の文面を出す', () => {
  const r = spawnSync(process.execPath, [script, json, 'x.html'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trimEnd().split('\n');
  assert.equal(lines.length, 9);
  assert.equal(lines[0], 'シナリオを作りました');
  assert.ok(lines[3].startsWith('- シナリオ: 5 件(追加したシナリオ: SC-001'));
  assert.ok(lines[4].startsWith('- 網羅: 確かめている 9 件、確かめていない 1 件、全 10 件'));
  assert.equal(lines[5], '- 前の回との差: なし(この工程の 1 回目)');
  assert.ok(lines[6].startsWith('- 足りない箇所: 1 件') && lines[7].startsWith('- 仮に決めた点: 2 件'));
});
test('読めない JSON は終了コード 1、引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script, 'なし.json', 'x.html'], { encoding: 'utf8' }).status, 1);
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
