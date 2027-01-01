#!/usr/bin/env node
// 目的: show-fix-plan.mjs が、仕分けの件数と、1 件ごとの前の文と後の文を出すかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixed } from './steps.mjs';

test('直す指摘の件数と、保留と、直しの記録を、番号を付けて出す', (t) => {
  const p = fixed(t);
  const out = p.ok(0, 'show-fix-plan.mjs', p.tmp);
  assert.ok(out.includes('- 直す指摘: 3 件\n- 規約集が決めた語: なし\n- 保留: 「ない文」(理由)、「手順」(理由)\n'));
  assert.ok(out.includes(`1. ${p.doc}\n   - 前の文: 内容を確かめる。\n   - 後の文: 担当者は、内容を確かめる。\n   - 元: docs/a.md:3\n`));
  p.no(2, '引数が', 'show-fix-plan.mjs');
});
