#!/usr/bin/env node
// 目的: make-sample.mjs が、結果のフォルダと DESIGN.md の見本を書き、2 回流しても同じ中身を書くことと、見本のフォルダがないときに終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs と、scripts/tests/sample/ のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { undecided } from '../check-decided-tokens.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const read = (d) => Object.fromEntries(['DESIGN.md', 'design-md-results/2026-12-04-1030/.gitignore', 'design-md-results/2026-12-04-1030/DESIGN.mdの下書き.md', 'design-md-results/2026-12-04-1030/DESIGN.mdに入れなかった決まり.md'].map((f) => [f, fs.readFileSync(path.join(d, f), 'utf8')]));

test('結果のフォルダと DESIGN.md の見本を書き、2 回流しても同じ中身', () => {
  const a = path.join(tmp, 'a');
  const b = path.join(tmp, 'b');
  assert.equal(spawnSync(process.execPath, [script, a], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [script, b], { encoding: 'utf8' }).status, 0);
  const x = read(a);
  assert.deepEqual(x, read(b));
  assert.equal(x['DESIGN.md'], x['design-md-results/2026-12-04-1030/DESIGN.mdの下書き.md']);
  assert.match(x['DESIGN.md'], /^---\nversion: alpha\n/);
  const decisions = JSON.parse(fs.readFileSync(path.join(a, 'design-md-results/2026-12-04-1030/決定.json'), 'utf8'));
  assert.deepEqual(undecided(x['DESIGN.md'], decisions), []);
});

test('見本のフォルダがないときは、終了コード 2 と中止の 2 行', () => {
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
