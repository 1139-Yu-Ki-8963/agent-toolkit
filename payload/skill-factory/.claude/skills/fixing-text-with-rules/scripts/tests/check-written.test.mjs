#!/usr/bin/env node
// 目的: check-written.mjs が、書いたファイルの 1 字の違いで止まるかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fixed, written } from './steps.mjs';

test('同じ中身なら 0 で、1 字でも違えば、元に戻すファイルを伝えて止まる', (t) => {
  const p = written(t);
  assert.equal(p.ok(0, 'check-written.mjs', p.tmp, '書く中身'), '同じ中身: 1 件\n');
  fs.appendFileSync(p.doc, 'x');
  p.no(1, 'docs/a.md を、版の記録', 'check-written.mjs', p.tmp, '書く中身');
  p.no(2, '戻す中身でない', 'check-written.mjs', p.tmp, 'ほか');
});

test('まだ書いていないファイルで止まる', (t) => {
  const p = fixed(t);
  p.ok(0, 'apply-fixes.mjs', p.tmp);
  p.no(1, '同じでない', 'check-written.mjs', p.tmp, '書く中身');
});
