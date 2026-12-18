#!/usr/bin/env node
// 目的: make-toc.mjs が、ファイルとフォルダの見出しの目次(行の範囲、深さ、名前、流れの語の有無)を JSON で出し、コードブロックの中の「#」を見出しにせず、読めないパスと 0 件のときに終了コード 1、引数なしで 2 を返すことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../make-toc.mjs、../../scripts/tests/受注の見本/業務の資料/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-toc.mjs');
const docs = path.join(here, '..', '..', 'scripts', 'tests', '受注の見本', '業務の資料');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-toc-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('見本のフォルダの目次が、ファイルの順に、見出しごとの行の範囲、深さ、名前、流れの語の有無を持つ JSON である', () => {
  const r = run(docs);
  assert.equal(r.status, 0, r.stderr);
  const toc = JSON.parse(r.stdout);
  assert.ok(toc['ファイル'][0]['パス'].endsWith('受注の業務フロー.md') && toc['ファイル'][0]['行の数'] === 17);
  assert.deepEqual(toc['ファイル'][0]['見出し'][1], { 行の範囲: '3-8', 深さ: 2, 名前: '1 受注の流れ', 流れの語: true });
  assert.deepEqual(toc['ファイル'][0]['見出し'][3], { 行の範囲: '15-17', 深さ: 2, 名前: '3 変更履歴', 流れの語: false });
  assert.ok(toc['ファイル'][1]['パス'].endsWith('受注の状態の移り変わり.md') && toc['ファイル'][1]['行の数'] === 15);
  assert.deepEqual(toc['ファイル'][1]['見出し'][2], { 行の範囲: '7-15', 深さ: 2, 名前: '2 移り変わりの表', 流れの語: true });
});

test('コードブロックの中の「#」の行と、名前が空の「#」の行は、見出しにしない。見出しのないファイルは、見出しを 0 件にする', () => {
  fs.writeFileSync(path.join(tmp, 'a.md'), '# 題\n\n```\n# これは見出しでない\n```\n\n## 本文\n文\n## \n');
  fs.writeFileSync(path.join(tmp, 'b.txt'), '見出しのない文\n');
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes('これは見出しでない'));
  const [a, b] = JSON.parse(r.stdout)['ファイル'];
  assert.deepEqual(a['見出し'].map((h) => [h['行の範囲'], h['名前']]), [['1-5', '題'], ['7-9', '本文']]);
  assert.equal(b['行の数'], 1);
  assert.deepEqual(b['見出し'], []);
});

test('読めないパスと、読むファイルが 0 件のときは終了コード 1、引数がないときは 2', () => {
  const empty = path.join(tmp, 'empty');
  fs.mkdirSync(empty);
  assert.equal(run(path.join(tmp, 'ない')).status, 1);
  const none = run(empty);
  assert.equal(none.status, 1);
  assert.ok(none.stderr.includes('理由: ') && none.stderr.includes('ユーザーが次にすること: '));
  assert.equal(run().status, 2);
});

test('--out を渡すと、標準出力と同じ目次の JSON をそのファイルに書き、形のファイルで確かめる', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, '目次.json');
  const r = run('--out', out, docs);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(out, 'utf8'), r.stdout);
  assert.equal(run('--out').status, 2);
});

test('見出しが 1 件もない業務の資料だけのときは、理由とユーザーが次にすることを出して終了コード 1 を返す', () => {
  const dir = path.join(tmp, 'nohead');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'c.md'), '見出しのない文\n');
  const r = run(dir);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('理由: ') && r.stderr.includes('見出し') && r.stderr.includes('ユーザーが次にすること: '));
});
