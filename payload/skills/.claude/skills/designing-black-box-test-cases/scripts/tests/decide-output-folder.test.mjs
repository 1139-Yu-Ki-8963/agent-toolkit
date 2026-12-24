#!/usr/bin/env node
// 目的: scripts/decide-output-folder.mjs が、工程ごとの出力先のフォルダを決め、誤りを終了コードで返すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../decide-output-folder.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decide-output-folder.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('単体は、出力先そのものを末尾の区切りなしで出す', () => {
  const r = run('out/', '単体');
  assert.equal(r.status, 0);
  assert.equal(r.stdout, 'out\n');
});

test('結合は <出力先>/<業務の名前> を出し、シナリオがそのフォルダにないと 1 を返す', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'decide-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.mkdirSync(path.join(tmp, '受注'));
  const scenario = path.join(tmp, '受注', 's.json');
  fs.writeFileSync(scenario, JSON.stringify({ 入力の定義: { 業務の名前: '受注' } }));
  assert.equal(run(tmp, '結合', scenario).stdout, path.join(tmp, '受注') + '\n');
  assert.equal(run(path.join(tmp, '受注'), '結合', scenario).status, 1);
});

test('引数の誤りは 2 を返す', () => {
  assert.equal(run('out').status, 2);
  assert.equal(run('out', '結合').status, 2);
});
