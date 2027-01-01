#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに、章「シナリオテストの表」を追加したテスト計画書を書き、2 回流しても同じ中身になることと、引数の誤りで終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'make-sample.mjs'), ...a], { encoding: 'utf8' });

test('見本を書き、2 回流しても同じ中身', () => {
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  const plan = path.join(tmp, 'skills', 'summarizing-logs', 'tests', 'テスト計画書.md');
  const first = fs.readFileSync(plan, 'utf8');
  assert.match(first, /\n\n## シナリオテストの表\n\n\| シナリオの番号 \|/);
  assert.match(first, /\| S1 \| 1 \| 流す \| なし \| 3、6、7 \| 1、2、3、4 \| 最終出力まで \|/);
  assert.match(first, /\n- 正常系で除いた phase: なし\n$/);
  assert.equal(run(tmp).status, 0);
  assert.equal(fs.readFileSync(plan, 'utf8'), first);
});

test('引数がないときは 2', () => assert.equal(run().status, 2));
