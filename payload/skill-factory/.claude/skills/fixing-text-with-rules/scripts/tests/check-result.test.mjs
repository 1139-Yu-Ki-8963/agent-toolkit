#!/usr/bin/env node
// 目的: check-result.mjs が、AI が書いた仕分けの結果と直しの記録の、抜けと食い違いで止まるかを確かめる
// 引数: なし
// 読むもの: 1 つ上のスクリプトと、2 つ上の references/委任の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import { fixed, place } from './steps.mjs';

test('仕分けの結果の、番号の抜けと、多数の判定に反する種類で止まる', (t) => {
  const p = fixed(t);
  const sorted = JSON.parse(p.read('仕分けの結果.json')).仕分けの結果;
  p.put('仕分けの結果.json', { 仕分けの結果: sorted.slice(1) });
  p.no(1, '番号 1 の行が 1 つでない', 'check-result.mjs', '3-6', p.tmp);
  p.put('仕分けの結果.json', { 仕分けの結果: sorted.map((s) => ({ ...s, 種類: '直す指摘' })) });
  p.no(1, '「保留」でない', 'check-result.mjs', '3-6', p.tmp);
  p.put('仕分けの結果.json', { 仕分けの結果: sorted.map((s) => ({ ...s, 理由: '決まらない' })) });
  p.no(1, '「決まらない」を持つ', 'check-result.mjs', '3-6', p.tmp);
  p.no(2, 'step の番号', 'check-result.mjs', '3-5', p.tmp);
});

test('直しの記録の、対の抜け、1 か所に決まらない前の文、重なる範囲、対象の外のファイルで止まる', (t) => {
  const p = fixed(t);
  const bad = (直し, word) => { p.put('直しの記録.json', { 直し, 保留に移した対: [] }); p.no(1, word, 'check-result.mjs', '3-7', p.tmp); };
  bad(p.pairs.slice(1), '直す指摘 1 の対がない');
  bad([{ ...p.pairs[0], 前の文: 'る。' }, ...p.pairs.slice(1)], '1 か所だけにない');
  bad([...p.pairs, { ...p.pairs[0], 前の文: '確かめる。', 元: '同じ原因の箇所' }], '重なる');
  bad([{ ...p.pairs[0], ファイル: `${p.root}/rule.md` }, ...p.pairs.slice(1)], '対象のファイルの一覧にない');
  bad([{ ...p.pairs[0], 後の文: p.pairs[0].前の文 }, ...p.pairs.slice(1)], '後の文が同じ');
});

test('直す件が 0 件のときは、終了コード 3 で終わる', (t) => {
  const q = place(t);
  q.put('多数の判定.json', { 多数の判定: [] });
  q.put('仕分けの結果.json', { 仕分けの結果: [] });
  q.ok(3, 'check-result.mjs', '3-6', q.tmp);
  const p = fixed(t);
  p.put('直しの記録.json', { 直し: [], 保留に移した対: p.pairs.map(({ ファイル, 前の文, 根拠, 元 }) => ({ ファイル, 前の文, 根拠, 元, 理由: '別の規則に反する' })) });
  p.ok(3, 'check-result.mjs', '3-7', p.tmp);
});
