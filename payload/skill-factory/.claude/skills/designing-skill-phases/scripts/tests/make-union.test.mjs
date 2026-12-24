#!/usr/bin/env node
// 目的: make-union.mjs が、2 つの返り値の表の値の番号が同じ行を 1 件に数えて最初の足りない記述を使い、番号の順に並べて終了コード 1 で出すことと、どちらも「指摘なし」のときは「指摘なし」を終了コード 0 で出すことと、決めた形でない返り値と引数の誤りで終了コード 2 と中止の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-union.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-union.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-union-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const file = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return p; };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('同じ値の番号は 1 件に数え、最初の足りない記述を使い、番号の順に並べて終了コード 1', () => {
  const a = file('a.md', '| 値の番号 | 足りない記述 |\n|---|---|\n| 5 | 目的が章 1 にない |\n| 2 | name が章 1 にない |\n');
  const b = file('b.md', '| 値の番号 | 足りない記述 |\n|---|---|\n| 2 | 章 1 に name がない |\n| 9 | 中間成果物が章 8 にない |\n');
  const r = run(a, b);
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, '| 値の番号 | 足りない記述 |\n|---|---|\n| 2 | name が章 1 にない |\n| 5 | 目的が章 1 にない |\n| 9 | 中間成果物が章 8 にない |\n');
});

test('片方が「指摘なし」のときは、もう片方の表の行だけを出す', () => {
  const r = run(file('c.md', '指摘なし\n'), file('d.md', '| 値の番号 | 足りない記述 |\n|---|---|\n| 1 | description が章 1 にない |\n'));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\| 1 \| description が章 1 にない \|/);
});

test('どちらも「指摘なし」のときは「指摘なし」を終了コード 0 で出す', () => {
  const r = run(file('e.md', '指摘なし\n'), file('f.md', '\n指摘なし\n'));
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '指摘なし\n');
});

test('決めた形でない返り値と、ないファイルと、引数がないときは終了コード 2 で中止の 2 行を出す', () => {
  const bad = run(file('g.md', '指摘なし\n'), file('h.md', '確かめました。問題はありません。\n'));
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^理由: レビュアー の返り値が決めた形と違う\(確かめました。問題はありません。\)。\nユーザーが次にすること: /);
  assert.equal(run(path.join(tmp, 'ない.md')).status, 2);
  assert.equal(run().status, 2);
});
