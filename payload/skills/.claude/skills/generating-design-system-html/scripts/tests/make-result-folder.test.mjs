#!/usr/bin/env node
// 目的: make-result-folder.mjs が、結果のフォルダと中身が * の .gitignore を作り、既にある .gitignore を書き換えないことと、引数が足りないときに終了コード 2 になることを確かめる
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
import { writeFixture } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'dsh-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(HERE, '..', name), ...a], { encoding: 'utf8' });
let n = 0;
const fixture = () => writeFixture(path.join(tmp, 'p' + (++n)));

test('結果のフォルダと .gitignore を作り、既にある .gitignore はそのまま残す', () => {
  const r = path.join(tmp, 'r', 'x');
  assert.equal(run('make-result-folder.mjs', r).status, 0);
  assert.equal(fs.readFileSync(path.join(r, '.gitignore'), 'utf8'), '*\n');
  fs.writeFileSync(path.join(r, '.gitignore'), 'x\n');
  assert.equal(run('make-result-folder.mjs', r).status, 0);
  assert.equal(fs.readFileSync(path.join(r, '.gitignore'), 'utf8'), 'x\n');
});

test('引数がないときは、終了コード 2 と標準エラーの 2 行', () => {
  const r = run('make-result-folder.mjs');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
