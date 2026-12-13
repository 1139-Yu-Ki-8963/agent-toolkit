#!/usr/bin/env node
// 目的: lib-plan.mjs の閉じた選択肢の件数と、表の読み方(縦線のエスケープ、章の中の最初の表)と、JSON を読めないときの中止の形を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の lib-plan.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { KINDS, ROWS, TECHS, CATS, CHAPTERS, CASE_COLUMNS, Stop, readJson, tableIn, cells } from '../lib-plan.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'lib-plan-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('閉じた選択肢の件数が、規約集とリファレンスの表の行の数と同じ', () => {
  assert.equal(Object.keys(KINDS).length, 12);
  assert.equal(ROWS.length, 12);
  assert.equal(TECHS.length, 11);
  assert.equal(CATS.length, 7);
  assert.equal(CHAPTERS.length, 9);
  assert.equal(CASE_COLUMNS.length, 13);
});

test('表のセルは、エスケープした縦線で区切らない。章の中の最初の表だけを読む', () => {
  assert.deepEqual(cells('| a \\| b | c |'), ['a \\| b', 'c']);
  const t = tableIn('# x\n\n## A\n\n| 列 |\n|---|\n| 1 |\n| 2 |\n\n| 別 |\n|---|\n| 3 |\n\n## B\n', 'A');
  assert.deepEqual(t, { header: ['列'], rows: [['1'], ['2']] });
  assert.equal(tableIn('# x\n', 'A'), null);
});

test('JSON を読めないときは、理由とユーザーが次にすることを持つ Stop を投げる', () => {
  const f = path.join(tmp, 'bad.json');
  fs.writeFileSync(f, '{');
  assert.throws(() => readJson(f), (e) => e instanceof Stop && /JSON として読めない/.test(e.reason) && e.todo.length > 0);
  assert.throws(() => readJson(path.join(tmp, 'none.json')), (e) => e instanceof Stop && /を読めない/.test(e.reason));
});
