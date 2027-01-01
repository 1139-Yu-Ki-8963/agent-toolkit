#!/usr/bin/env node
// 目的: apply-fixes.mjs が、対象のファイルを書かずに、直した全文と直す前の写しを一時フォルダに書くかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DOC, fixed } from './steps.mjs';

test('対象のファイルを変えずに、3 つの対を当てた全文と、直す前の写しを書く', (t) => {
  const p = fixed(t);
  const out = p.ok(0, 'apply-fixes.mjs', p.tmp);
  assert.equal(out, `書くファイル: ${p.tmp}/書く中身/1.md → ${p.doc}\n`);
  assert.equal(fs.readFileSync(p.doc, 'utf8'), DOC);
  assert.equal(p.read('直す前の写し/1.md'), DOC);
  assert.equal(p.read('書く中身/1.md'), '# 手順\n\n担当者は、内容を確かめる。\n\n担当者は、表を | で区切る。\n\n担当者は、結果を送る。\n');
});

test('承認のあとに前の文が消えたファイルで止まる', (t) => {
  const p = fixed(t);
  fs.writeFileSync(p.doc, '# 手順\n');
  p.no(1, '内容を確かめる。', 'apply-fixes.mjs', p.tmp);
});
