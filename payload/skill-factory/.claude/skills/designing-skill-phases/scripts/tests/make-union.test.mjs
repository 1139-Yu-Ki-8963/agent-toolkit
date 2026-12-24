#!/usr/bin/env node
// 目的: make-union.mjs が、2 つの返り値の JSON の値の番号が同じ指摘を 1 件に数えて最初の足りない記述を使い、番号の順に並べて終了コード 1 で出すことと、どちらも指摘が 0 件のときは「指摘なし」を 0 で出すことと、決めた形でない返り値と一覧にない番号で 5、写す値の一覧の外れで 6、引数の誤りで 2 と中止の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-union.mjs、references/ の形のファイル、ajv-skip.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-union.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-union-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const file = (name, v) => { const p = path.join(tmp, name); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v)); return p; };
const found = (...rows) => ({ 指摘: rows.map(([番号, 足りない記述]) => ({ 番号, 足りない記述 })) });
const values = file('写す値の一覧.json', { 写す値の一覧: Array.from({ length: 12 }, (_, i) => ({ 番号: String(i + 1), 値の名前: '名前', 値: 'x', 構成の案の置き場: '章 1' })) });
const run = (a, b, list = values) => spawnSync(process.execPath, [script, file('a.json', a), file('b.json', b), list], { encoding: 'utf8' });
const HEAD = '| 値の番号 | 足りない記述 |\n|---|---|\n';

test('同じ値の番号は 1 件に数え、最初の足りない記述を使い、番号を数として並べて終了コード 1', { skip: AJV_SKIP }, () => {
  const r = run(found(['10', '目的が章 1 にない'], ['2', 'name が章 1 にない']), found(['2', '章 1 に name がない'], ['9', '中間成果物が章 8 にない']));
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, `${HEAD}| 2 | name が章 1 にない |\n| 9 | 中間成果物が章 8 にない |\n| 10 | 目的が章 1 にない |\n`);
});

test('片方の指摘が 0 件のときは、もう片方の指摘だけを、縦線と改行で表をずらさずに出す', { skip: AJV_SKIP }, () => {
  const r = run(found(), found(['1', 'a | b\nc']));
  assert.equal(r.status, 1);
  assert.equal(r.stdout, `${HEAD}| 1 | a \\| b c |\n`);
});

test('どちらも指摘が 0 件のときは「指摘なし」を終了コード 0 で出す', { skip: AJV_SKIP }, () => {
  const r = run(found(), found());
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '指摘なし\n');
});

test('決めた形でない返り値と、一覧にない番号は 5、写す値の一覧の外れは 6 で、中止の 2 行を出す', { skip: AJV_SKIP }, () => {
  for (const [r, code, word] of [
    [run(found(), '確かめました。'), 5, 'b.json'],
    [run({ 指摘: [{ 番号: '1' }] }, found()), 5, 'a.json'],
    [run(found(['13', 'x']), found()), 5, '13'],
    [run(found(), found(), path.join(tmp, 'ない.json')), 6, 'ない.json'],
  ]) {
    assert.equal(r.status, code, r.stderr);
    // 使う人が、理由と直し方を 1 行ずつ読めるように、標準エラーが 2 行だけであることを確かめる
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
    assert.ok(r.stderr.includes(word), r.stderr);
  }
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
