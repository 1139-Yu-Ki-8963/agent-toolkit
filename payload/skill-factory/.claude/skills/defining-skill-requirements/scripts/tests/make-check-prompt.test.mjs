#!/usr/bin/env node
// 目的: make-check-prompt.mjs が、突き合わせる観点で 2 つの指示文を選び、下書きの章 6 を除き、答えの一覧を 1 行 1 件(0 件は「なし」)で、語の定義の表を 2 つの観点のときだけ埋めるかと、形の違う材料と引数の誤りで止まるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-check-prompt.mjs と、references/要件定義書の雛形と判定の基準.md と references/突き合わせの材料.schema.jsonと、ajv-skip.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-check-prompt.mjs');
const run = (material) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-check-prompt-'));
  try {
    const file = path.join(tmp, 'm.json');
    fs.writeFileSync(file, JSON.stringify(material));
    return spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
const draft = '# 下書き\n\n## 1. 要求\n\n本文 $& を含む\n\n## 6. 値の出どころ\n\n出どころの表\n';
const answers = [{ 番号: '6-1', 質問の文: '何を読みますか。', 答え: '議事録' }];

test('2 つの観点の指示文の 3 つの空欄を埋め、章 6 を除く', { skip: AJV_SKIP }, () => {
  const r = run({ 突き合わせる観点: '観点 1 と観点 2', 下書き: draft, 答えの一覧: answers, 語の定義の表: '| 語 | 項目 |' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^レビュアーは、要件定義書の下書きを初めて読む。/);
  assert.match(r.stdout, /観点 2:/);
  assert.match(r.stdout, /本文 \$& を含む/);
  assert.doesNotMatch(r.stdout, /値の出どころ|出どころの表/);
  assert.match(r.stdout, /\n6-1、何を読みますか。、議事録\n/);
  assert.match(r.stdout, /\| 語 \| 項目 \|/);
  assert.doesNotMatch(r.stdout, /<要件定義書の下書きの章 6 を除く全文>|<答えの一覧|<語の定義の表>/);
});

test('観点 1 だけの指示文は語の定義の表を持たず、答えが 0 件なら「なし」', { skip: AJV_SKIP }, () => {
  const r = run({ 突き合わせる観点: '観点 1 だけ', 下書き: draft, 答えの一覧: [], 語の定義の表: '| 語 | 項目 |' });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /観点 2|語の定義の表|\| 語 \| 項目 \|/);
  assert.match(r.stdout, /答えの一覧:\nなし\n/);
});

test('観点の外の値と、欄の抜けた材料は、外れの欄を出して終了コード 1', { skip: AJV_SKIP }, () => {
  const r = run({ 突き合わせる観点: '観点 3', 下書き: draft, 答えの一覧: answers });
  assert.match(r.stderr, /\/突き合わせる観点: /);
  assert.match(r.stderr, /\/語の定義の表: 必須の欄がない/);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
