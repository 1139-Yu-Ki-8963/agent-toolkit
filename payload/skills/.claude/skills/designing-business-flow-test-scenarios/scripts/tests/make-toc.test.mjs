#!/usr/bin/env node
// 目的: make-toc.mjs が、ファイルとフォルダの見出しの目次(行の範囲、深さ、名前、流れの語の有無)を出し、コードブロックの中の「#」を見出しにせず、読めないパスと 0 件のときに終了コード 1、引数なしで 2 を返すことを確かめる。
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

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-toc.mjs');
const docs = path.join(here, '..', '..', 'scripts', 'tests', '受注の見本', '業務の資料');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-toc-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('見本のフォルダの目次が、ファイルの順に、見出しごとの行の範囲、深さ、名前、流れの語の有無を持つ', () => {
  const r = run(docs);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trimEnd().split('\n');
  assert.ok(lines[0].startsWith('# ') && lines[0].endsWith('受注の業務フロー.md\t17'));
  assert.ok(lines.includes('3-8\t2\t1 受注の流れ\t流れの語あり'));
  assert.ok(lines.includes('15-17\t2\t3 変更履歴\t'));
  assert.ok(lines.some((l) => l.startsWith('# ') && l.endsWith('受注の状態の移り変わり.md\t15')));
  assert.ok(lines.includes('7-15\t2\t2 移り変わりの表\t流れの語あり'));
});

test('コードブロックの中の「#」の行は、見出しにしない。見出しのないファイルは、見出しの行を 0 件にする', () => {
  fs.writeFileSync(path.join(tmp, 'a.md'), '# 題\n\n```\n# これは見出しでない\n```\n\n## 本文\n文\n');
  fs.writeFileSync(path.join(tmp, 'b.txt'), '見出しのない文\n');
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes('これは見出しでない'));
  assert.ok(r.stdout.includes('1-5\t1\t題\t') && r.stdout.includes('7-8\t2\t本文\t'));
  assert.ok(r.stdout.includes('b.txt\t1'));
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

test('--out を渡すと、標準出力と同じ目次をそのファイルにも書く', () => {
  const out = path.join(tmp, '目次.txt');
  const r = run('--out', out, docs);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(out, 'utf8'), r.stdout);
  assert.equal(run('--out').status, 2);
});
