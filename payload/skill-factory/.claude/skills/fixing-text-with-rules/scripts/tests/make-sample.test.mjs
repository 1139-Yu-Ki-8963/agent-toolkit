#!/usr/bin/env node
// 目的: make-sample.mjs が、2 つの見本を、一時フォルダの名前を残さずに書くかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { place } from './steps.mjs';

test('直した文書と修正の結果を書き、一時フォルダのパスを残さない', (t) => {
  const p = place(t);
  p.ok(0, 'make-sample.mjs', p.tmp);
  assert.ok(p.read('直した文書.txt').includes('担当者は、保存の前に内容を確かめる。'));
  const result = p.read('修正の結果.txt');
  assert.ok(result.includes('docs/申請の手順.md(前の文「保存の前に内容を確かめる。」') && !result.includes('fixing-text-sample-'));
  p.no(2, '見本のフォルダ', 'make-sample.mjs');
});
