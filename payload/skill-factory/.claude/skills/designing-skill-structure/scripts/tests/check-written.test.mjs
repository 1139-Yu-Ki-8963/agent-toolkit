#!/usr/bin/env node
// 目的: check-written.mjs が、書く先の中身が一時フォルダの中の中身と 1 字も違わないときだけ終了コード 0 で書いたファイルの一覧に追加し、違うかないときは 1、引数の誤りは 2 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-written.mjs と references/ の形のファイルと、ajv-skip.mjs が読む Ajv 一式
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-written.mjs');
const setup = (fn) => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-'));
  try {
    const tmp = path.join(root, 'tmp');
    const dest = path.join(root, 'out', '分割設計書.md');
    const src = path.join(tmp, '書く中身', '分割設計書.md');
    fs.mkdirSync(path.dirname(src), { recursive: true });
    fs.writeFileSync(src, '# 分割設計書\n');
    fs.writeFileSync(path.join(tmp, '書く一覧.json'), JSON.stringify({ 書く一覧: [{ 書く先: dest, 中身のパス: src, 既にある: false }], 変更なし: [] }));
    const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
    fn({ tmp, dest, run });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
};

test('書く先が一時フォルダの中の中身と同じなら 0 で、書いたファイルの一覧に追加する', { skip: AJV_SKIP }, () => setup(({ tmp, dest, run }) => {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, '# 分割設計書\n');
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, '書いたファイルの一覧.json'), 'utf8')), [dest]);
}));

test('末尾の改行だけ違うか、書く先がないときは 1 で、書いたファイルの一覧を書かない', { skip: AJV_SKIP }, () => setup(({ tmp, dest, run }) => {
  let r = run(tmp);
  assert.equal(r.status, 1);
  // 使う人が、理由と直し方を 1 行ずつ読めるように、標準エラーが 2 行だけであることを確かめる
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, '# 分割設計書');
  r = run(tmp);
  assert.equal(r.status, 1);
  assert.equal(fs.existsSync(path.join(tmp, '書いたファイルの一覧.json')), false);
}));

test('書く一覧が 0 件なら 0、引数の誤りは 2', { skip: AJV_SKIP }, () => setup(({ tmp, run }) => {
  fs.writeFileSync(path.join(tmp, '書く一覧.json'), JSON.stringify({ 書く一覧: [], 変更なし: [] }));
  assert.equal(run(tmp).status, 0);
  assert.equal(run().status, 2);
}));
