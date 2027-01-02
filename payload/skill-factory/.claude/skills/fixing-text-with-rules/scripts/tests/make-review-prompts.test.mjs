#!/usr/bin/env node
// 目的: make-review-prompts.mjs が、査読と突き合わせの 2 つの指示文の空欄を埋めるかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { written } from './steps.mjs';

test('直しの記録と、保留を足した直さないと決めた箇所を書き込み、空欄を残さない', (t) => {
  const p = written(t);
  p.ok(0, 'make-review-prompts.mjs', p.tmp);
  const review = p.read('突き合わせの指示文.md');
  assert.ok(review.includes('| 申請 | すべての規則 | 決まった名前 |') && review.includes('| 手順 | rule.md 文には主語を書く | 理由 |'));
  assert.ok(review.includes('| ファイル:行 | 根拠 | 引用 | 違反の内容 | 直し方の案 |'));
  const meaning = p.read('査読の指示文.md');
  assert.ok(meaning.includes('"番号":"3"') && meaning.includes('| 番号 | 意味 | 理由 |') && !meaning.includes('| 番号 | 判定 | 理由 |'));
  for (const text of [review, meaning]) assert.ok(text.includes(p.doc) && !/<(規約集のパス|直したファイルのパス|直さないと決めた箇所)の一覧>|<直しの記録>/.test(text));
});
