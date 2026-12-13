#!/usr/bin/env node
// 目的: make-result-folder.mjs が、書く先のフォルダと結果のフォルダの .gitignore を作り、既にある .gitignore を書き換えないことと、引数が足りないときに終了コード 2 と標準エラーの 2 行で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-result-folder.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-result-folder.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-result-folder-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('書く先のフォルダと .gitignore を作り、既にある .gitignore はそのまま残す', () => {
  const results = path.join(tmp, 'r');
  assert.equal(run(path.join(results, '調べ直し-2'), results).status, 0);
  assert.ok(fs.existsSync(path.join(results, '調べ直し-2')));
  assert.equal(fs.readFileSync(path.join(results, '.gitignore'), 'utf8'), '*\n');
  fs.writeFileSync(path.join(results, '.gitignore'), 'x\n');
  assert.equal(run(results, results).status, 0);
  assert.equal(fs.readFileSync(path.join(results, '.gitignore'), 'utf8'), 'x\n');
});

test('引数が足りないときは、終了コード 2 と標準エラーの 2 行', () => {
  const r = run(path.join(tmp, 'x'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
