#!/usr/bin/env node
// 目的: make-answer-html.mjs が、承認の候補を 10 件ずつの組に分け、組ごとの質問の文に答えの書き方を持たせ、入力欄と保存のボタンを持たない見るだけの HTML を書き、初回で多いときだけ案内を出し、候補が 0 件のときに止まることと、check-group-numbers.mjs が、組の一覧の候補の番号のうち、承認の候補の一覧にない番号を見つけることを確かめる
// 引数: なし
// 読むもの: ../make-answer-html.mjs、../check-group-numbers.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { GUIDE, makeGroups } from '../make-answer-html.mjs';
import { checkGroupNumbers } from '../check-group-numbers.mjs';
import { runScript } from './pipeline-helper.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import test from 'node:test';
import { put, tmpDir } from './ledger-fixture.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('make-answer-html', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('make-answer-html-');
try {
  const cand = (i, f = '貸出') => ({ 候補の番号: i, 種類: 'つながりの案', 機能: f, 上流の記載: `U-${i}`, 下流の記載: `D-${i}`, 質問の文: `質問 ${i} <b>太字</b>`, 元: { 表: 'pending', pending_id: i } });
  // 組の一覧の候補の番号が、承認の候補の一覧にないときは、外れとして返す
  {
    const d = path.join(tmp, 'numbers');
    put(d, '承認の候補の一覧.json', JSON.stringify({ 候補: [cand(1)] }));
    assert.deepEqual(checkGroupNumbers({ 組の一覧: [{ 候補の番号: [1] }] }, d), []);
    assert.equal(checkGroupNumbers({ 組の一覧: [{ 候補の番号: [1, 2] }] }, d).length, 1);
  }
  // 組の分け方
  const g = makeGroups(Array.from({ length: 25 }, (_, i) => cand(i + 1)));
  assert.deepEqual(g.map((x) => x.候補の番号.length), [10, 10, 5]);
  assert.deepEqual(g.map((x) => x.候補の番号の範囲), ['1 から 10', '11 から 20', '21 から 25']);
  // 質問の文が組の見出しから始まることと、10 件目が行の頭から始まることを確かめるため、^ と \n を使い、括弧は文字として合わせる
  assert.match(g[0].質問の文, /^組 1\(候補 1 から 10。全 3 組\)の承認の候補です。答えの書き方: 承認 1,2 却下 3 今は決めない 4/);
  assert.match(g[0].質問の文, /\n10\. \[つながりの案\] 質問 10/);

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
  // 外のファイルを読む書き方(script の src、link、@import、URL)のどれか 1 つでもあれば見つけるため、4 つを | で並べる
  assert.ok(!/<script[^>]*\ssrc=|<link\s|@import|https?:\/\//.test(html));
  assert.ok(html.includes('--so-fg') && html.includes('so-theme'), '共通の CSS と切り替えの JS の写しを入れる');
  // 初回で多いとき: 案内
  put(work, '承認の候補の一覧.json', JSON.stringify({ ...list, 初回で多いか: 'はい' }));
  assert.ok(runScript('make-answer-html.mjs', [work]).stdout.includes(`- 案内: ${GUIDE}`));
  assert.equal(GUIDE, '初回で承認の候補が多いため、候補を機能の順に並べて、組ごとに答えを受けます。');
  // 候補が 0 件、一覧がないとき
  put(work, '承認の候補の一覧.json', JSON.stringify({ 候補: [], 聞き方: 'なし', 初回で多いか: 'いいえ' }));
  assert.equal(runScript('make-answer-html.mjs', [work]).status, 1);
  assert.equal(runScript('make-answer-html.mjs', [path.join(tmp, 'ない')]).status, 1);
  assert.equal(runScript('make-answer-html.mjs', []).status, 2);
  console.log('make-answer-html.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
