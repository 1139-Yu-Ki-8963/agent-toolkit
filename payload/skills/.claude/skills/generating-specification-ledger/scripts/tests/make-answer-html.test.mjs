#!/usr/bin/env node
// 目的: make-answer-html.mjs が、承認の候補を 10 件ずつの組に分け(初回で多いときは機能ごと)、組ごとの質問の文に答えの書き方を持たせ、入力欄と保存のボタンを持たない見るだけの HTML を書き、初回で多いときだけ案内を出し、候補が 0 件のときに止まることを確かめる
// 引数: なし
// 読むもの: ../make-answer-html.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { GUIDE, makeGroups } from '../make-answer-html.mjs';
import { runScript } from './pipeline-helper.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { put, tmpDir } from './ledger-fixture.mjs';

// 形の確かめは Ajv を使うので、.tools/ に Ajv 一式がそろわないときは、理由を出して飛ばす
if (AJV_SKIP) {
  console.log(`make-answer-html.test.mjs: 飛ばした(${AJV_SKIP})`);
  process.exit(0);
}
const tmp = tmpDir('make-answer-html-');
try {
  const cand = (i, f = '貸出') => ({ 候補の番号: i, 種類: 'つながりの案', 機能: f, 上流の記載: `U-${i}`, 下流の記載: `D-${i}`, 質問の文: `質問 ${i} <b>太字</b>`, 元: { 表: 'pending', pending_id: i } });
  // 組の分け方
  const g = makeGroups(Array.from({ length: 25 }, (_, i) => cand(i + 1)), false);
  assert.deepEqual(g.map((x) => x.候補の番号.length), [10, 10, 5]);
  assert.deepEqual(g.map((x) => x.候補の番号の範囲), ['1 から 10', '11 から 20', '21 から 25']);
  assert.match(g[0].質問の文, /^組 1\(候補 1 から 10。全 3 組\)の承認の候補です。答えの書き方: 承認 1,2 却下 3 今は決めない 4/);
  assert.match(g[0].質問の文, /\n10\. \[つながりの案\] 質問 10/);
  // 機能ごと: 11 件の機能は 10 件と 1 件に分け、機能が変わる所で組を切る
  const mixed = [...Array.from({ length: 11 }, (_, i) => cand(i + 1, '貸出')), ...Array.from({ length: 3 }, (_, i) => cand(i + 12, '返却'))];
  const byF = makeGroups(mixed, true);
  assert.deepEqual(byF.map((x) => x.候補の番号.length), [10, 1, 3]);
  assert.deepEqual(byF.map((x) => x.候補の番号の範囲), ['1 から 10', '11', '12 から 14']);
  // 番号が続かない組は、番号を読点で並べる
  const gaps = makeGroups([cand(1, '返却'), cand(2, '貸出'), cand(3, '返却')], true);
  assert.deepEqual(gaps.map((x) => x.候補の番号), [[2], [1, 3]]);
  assert.equal(gaps[1].候補の番号の範囲, '1、3');

  // コマンド
  const work = path.join(tmp, 'work');
  const list = { 候補: Array.from({ length: 25 }, (_, i) => cand(i + 1)), 聞き方: '組', 初回で多いか: 'いいえ' };
  put(work, '承認の候補の一覧.json', JSON.stringify(list));
  const r = runScript('make-answer-html.mjs', [work]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trimEnd().split('\n'), ['**承認の候補を組に分けました**', `- 見る HTML: ${path.join(work, '承認の候補を見る.html')}`]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(work, '組の一覧.json'), 'utf8')).組の一覧.length, 3);
  const html = fs.readFileSync(path.join(work, '承認の候補を見る.html'), 'utf8');
  // 見るだけの HTML: 入力欄、保存のボタン、フォームを持たず、文字は逃がし、外のファイルを読まない
  assert.ok(!/<input|<form|<textarea|<button|<select/.test(html));
  assert.ok(html.includes('質問 1 &lt;b&gt;太字&lt;/b&gt;') && !html.includes('<b>太字</b>'));
  assert.ok(html.includes('組 3(候補 21 から 25)'));
  assert.ok(!/<script[^>]*\ssrc=|<link\s|@import|https?:\/\//.test(html));
  assert.ok(html.includes('--so-fg') && html.includes('so-theme'), '共通の CSS と切り替えの JS の写しを入れる');
  // 初回で多いとき: 機能ごとの組と、案内
  put(work, '承認の候補の一覧.json', JSON.stringify({ ...list, 初回で多いか: 'はい' }));
  assert.ok(runScript('make-answer-html.mjs', [work]).stdout.includes(`- 案内: ${GUIDE}`));
  assert.equal(GUIDE, '初回で承認の候補が多いため、組を機能ごとにまとめ、組ごとに答えを受けます。');
  // 候補が 0 件、一覧がないとき
  put(work, '承認の候補の一覧.json', JSON.stringify({ 候補: [], 聞き方: 'なし', 初回で多いか: 'いいえ' }));
  assert.equal(runScript('make-answer-html.mjs', [work]).status, 1);
  assert.equal(runScript('make-answer-html.mjs', [path.join(tmp, 'ない')]).status, 1);
  assert.equal(runScript('make-answer-html.mjs', []).status, 2);
  console.log('make-answer-html.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
