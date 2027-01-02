#!/usr/bin/env node
// 目的: show-result.mjs が、直した対、戻した対、保留、新しい違反を分けて出すかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { place, written } from './steps.mjs';

test('残った直しと、戻した直しと、その理由を分けて出す', (t) => {
  const p = written(t);
  p.meanings('変わった', '同じ', '同じ');
  p.reviews(p.row(1, '別の語'), p.row(1, '別の語'));
  p.ok(0, 'decide-reverts.mjs', p.tmp);
  const out = p.ok(0, 'show-result.mjs', p.tmp);
  assert.ok(out.startsWith(`**修正の結果**\n\n- 直した対:\n  - ${p.doc}(前の文「表を | で区切る。」`));
  assert.ok(out.includes('- 戻した対:\n') && out.includes('意味が変わった: 理由1') && out.includes('「別の語」'));
  assert.ok(out.includes('| ない文 | rule.md 文には主語を書く | 理由 |'));
});

test('指摘が 0 件のときは、どの項目も「なし」と出す', (t) => {
  const p = place(t);
  p.put('確かめた依頼.json', { 対象のファイルの一覧: [p.doc], 規約集のパスの一覧: [], 直さないと決めた箇所の一覧: [] });
  p.put('多数の判定.json', { 多数の判定: [] });
  p.put('仕分けの結果.json', { 仕分けの結果: [] });
  assert.equal(p.ok(0, 'show-result.mjs', p.tmp).match(/: なし$/gm).length, 6);
});
