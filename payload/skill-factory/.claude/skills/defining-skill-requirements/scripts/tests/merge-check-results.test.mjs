#!/usr/bin/env node
// 目的: merge-check-results.mjs が、2 つの返り値の同じ組を 1 件にして先の行を使い、答えの番号の行を答えの一覧の順に、語の行をそのあとに並べるかと、2 つとも「指摘なし」で「指摘なし」を出すかと、形の違う返り値と引数の誤りで止まるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の merge-check-results.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'merge-check-results.mjs');
const H = '| 答えの番号か語 | 項目 | 足りない記述か 2 通りの読み |\n|---|---|---|\n';
const run = (a, b) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'merge-check-results-'));
  try {
    fs.writeFileSync(path.join(tmp, '1.md'), a);
    fs.writeFileSync(path.join(tmp, '2.md'), b);
    fs.writeFileSync(path.join(tmp, 'm.json'), JSON.stringify({ 答えの一覧: [{ 番号: '6-1' }, { 番号: '深掘り 1' }, { 番号: '7-3' }] }));
    return spawnSync(process.execPath, [script, path.join(tmp, '1.md'), path.join(tmp, '2.md'), path.join(tmp, 'm.json')], { encoding: 'utf8' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

test('同じ組は 1 件にして先の行を使い、答えの一覧の順、語の行の順に並べる', () => {
  const r = run(`${H}| 7-3 | なし | 一人目 |\n| 要約 | 範囲 | 全文、要点 |\n`, `${H}| 7-3 | なし | 二人目 |\n| 6-1 | なし | 章 1 にない |\n| 議事録 | 何か | 紙、ファイル |\n`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, `${H}| 6-1 | なし | 章 1 にない |\n| 7-3 | なし | 一人目 |\n| 要約 | 範囲 | 全文、要点 |\n| 議事録 | 何か | 紙、ファイル |\n`);
});

test('2 つとも「指摘なし」なら「指摘なし」', () => {
  const r = run('指摘なし\n', '指摘なし');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '指摘なし\n');
});

test('形の違う返り値は終了コード 1、引数の誤りは 2', () => {
  const r = run('OK です', '指摘なし');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  assert.equal(spawnSync(process.execPath, [script, 'a']).status, 2);
});
