#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに最終出力の見本(実行のフォルダ、実行の記録、判定者の返り値、判定の記録)だけを書き、2 回流しても同じ中身になり、架空の入力を残さないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const list = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort();

test('最終出力の見本を書き、2 回流しても同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const [a, b] = [path.join(tmp, 'a'), path.join(tmp, 'b')];
    for (const d of [a, b]) assert.equal(spawnSync(process.execPath, [script, d], { encoding: 'utf8' }).status, 0);
    const run = 'skills/summarizing-logs/tests/2026-12-09-1030';
    assert.deepEqual(list(a), [
      `${run}/1-1-実行の記録.md`,
      `${run}/1/skills/summarizing-logs/SKILL.md`,
      `${run}/1/skills/summarizing-logs/scripts/tests/count-log-levels.test.mjs`,
      `${run}/テスト計画書.md`,
      `${run}/判定の記録.md`,
      `${run}/判定者の返り値-1.json`,
      `${run}/判定者の返り値-2.json`,
    ].sort(), '最終出力だけを残す');
    for (const f of list(a)) assert.equal(fs.readFileSync(path.join(a, f), 'utf8'), fs.readFileSync(path.join(b, f), 'utf8'), `${f} が 2 回で同じ`);
    assert.match(fs.readFileSync(path.join(a, run, '判定の記録.md'), 'utf8'), /\| 7 \| 1 \| 0 \| 0 \|/);
    assert.equal(spawnSync(process.execPath, [script]).status, 2, '引数が足りないときは 2');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
