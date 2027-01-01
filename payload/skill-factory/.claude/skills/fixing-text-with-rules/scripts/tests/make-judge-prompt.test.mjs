#!/usr/bin/env node
// 目的: make-judge-prompt.mjs が、対象を絞り、指摘を分けて指示文を作り、形の違う入力で止まるかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HEAD, place, fixed } from './steps.mjs';

test('直せるファイルだけを集め、同じ指摘を 1 件にし、外れた指摘を分け、空欄を埋める', (t) => {
  const p = fixed(t);
  const request = JSON.parse(p.read('確かめた依頼.json'));
  assert.deepEqual(request.対象のファイルの一覧, [p.doc, `${p.root}/docs/b.html`]);
  assert.deepEqual(request.直さないと決めた箇所の一覧, ['| 申請 | すべての規則 | 決まった名前 |']);
  const given = JSON.parse(p.read('判定に渡す指摘の一覧.json'));
  assert.deepEqual(given.判定に渡す指摘の一覧.map((f) => f.番号), ['1', '2', '3', '5']);
  assert.deepEqual(given.対象の外の指摘の一覧.map((f) => [f.番号, f.理由]), [['4', '引用が、指摘のファイルにない']]);
  const prompt = p.read('判定の指示文.md');
  assert.ok(!/<(規約集|対象のファイル)のパスの一覧>|<判定に渡す指摘の一覧>|<直さないと決めた箇所の一覧>/.test(prompt), '空欄が残らない');
  assert.ok(prompt.includes('表を \\| で区切る。') && prompt.includes('| 番号 | 判定 | 理由 |') && !prompt.includes('## 意味の比較'), '判定の返す書式だけを続ける');
});

test('指摘が 0 件のときは、終了コード 3 で、指示文を作らない', (t) => {
  const p = place(t);
  p.put('受け取った指摘の一覧.md', '指摘なし\n');
  p.ok(3, 'make-judge-prompt.mjs', p.tmp, 'docs', 'なし', 'なし');
  assert.throws(() => p.read('判定の指示文.md'));
});

test('ない規約集、直せるファイルのない対象、形の違う入力で止まる', (t) => {
  const p = place(t);
  p.put('受け取った指摘の一覧.md', HEAD + p.row(3, '内容を確かめる。'));
  p.no(1, 'none.md がない', 'make-judge-prompt.mjs', p.tmp, 'docs', 'none.md', 'なし');
  p.no(1, '規約集のファイル名がない', 'make-judge-prompt.mjs', p.tmp, 'docs', 'なし', 'なし');
  p.no(1, 'none がない', 'make-judge-prompt.mjs', p.tmp, 'none', 'rule.md', 'なし');
  p.no(1, '直せる', 'make-judge-prompt.mjs', p.tmp, 'docs/skill', 'rule.md', 'なし');
  p.no(1, '3 つの列', 'make-judge-prompt.mjs', p.tmp, 'docs', 'rule.md', '申請');
  p.no(2, '引数が', 'make-judge-prompt.mjs', p.tmp);
  p.put('受け取った指摘の一覧.md', '直してください\n');
  p.no(1, '5 列の表', 'make-judge-prompt.mjs', p.tmp, 'docs', 'rule.md', 'なし');
});
