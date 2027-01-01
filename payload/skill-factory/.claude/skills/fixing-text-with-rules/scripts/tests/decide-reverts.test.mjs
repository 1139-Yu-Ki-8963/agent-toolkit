#!/usr/bin/env node
// 目的: decide-reverts.mjs が、意味が変わった直しと、2 人がそろって指した直しだけを戻すかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DOC, SUBJECT, written, copyOut } from './steps.mjs';

test('戻す直しだけを前の文に戻し、残りの直しを保ち、直した文の外の違反を分ける', (t) => {
  const p = written(t);
  p.meanings('変わった', '同じ', '同じ');
  p.reviews(p.row(7, '結果を送る。') + p.row(5, '表を') + p.row(1, '別の語'), `| ${p.doc}:7 | ${SUBJECT} | 結果を送る。 | 内容 | 案 |\n${p.row(1, '別の語')}`);
  copyOut(p.ok(0, 'decide-reverts.mjs', p.tmp));
  p.ok(0, 'check-written.mjs', p.tmp, '戻す中身');
  assert.equal(fs.readFileSync(p.doc, 'utf8'), DOC.replace('表を |', '担当者は、表を |'));
  const result = JSON.parse(p.read('戻した結果.json'));
  assert.deepEqual(result.戻す直しの一覧.map((r) => [r.番号, r.理由]), [['1', '意味が変わった: 理由1'], ['3', `新しい違反: ${SUBJECT}`]]);
  assert.deepEqual(result.新しく出た違反の一覧.map((f) => f.引用), ['別の語']);
});

test('戻す直しが 0 件のときは、終了コード 3 で終わる', (t) => {
  const p = written(t);
  p.meanings('同じ', '同じ', '同じ');
  p.reviews('', '');
  p.ok(3, 'decide-reverts.mjs', p.tmp);
});

test('レビュアーの返り値が 2 つともないときは、していないことを結果に出し、片方だけないときは止まる', (t) => {
  const p = written(t);
  p.meanings('同じ', '同じ', '同じ');
  p.ok(3, 'decide-reverts.mjs', p.tmp);
  assert.ok(p.ok(0, 'show-result.mjs', p.tmp).includes('新しく出た違反: 突き合わせ直しをしていない'));
  p.put('レビュアーの返り値-1.md', '指摘なし\n');
  p.no(1, 'レビュアーの返り値-2.md', 'decide-reverts.mjs', p.tmp);
});

test('形の違う返り値で、元に戻すファイルを伝えて止まる', (t) => {
  const p = written(t);
  p.meanings('同じ', '同じ');
  p.reviews('', '');
  p.no(1, '査読者の返り値が', 'decide-reverts.mjs', p.tmp);
  p.meanings('同じ', '同じ', '同じ');
  p.put('レビュアーの返り値-2.md', '問題はありません\n');
  p.no(1, 'レビュアーの返り値-2.md', 'decide-reverts.mjs', p.tmp);
});
