#!/usr/bin/env node
// 目的: decide-ask-mode.mjs が、候補の件数で聞き方(4 件まで、5 件から 10 件、11 件以上)を決め、10 件ずつの組に分け、0 件で終了コード 5、聞き直しで組の番号を続けるかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/、tests/make-sample-input/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { INPUT, build, docArgs, firstHalf, mkWork, must, plan, readJson, secondHalf, sh } from './test-helper.mjs';

test('decide-ask-mode', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    firstHalf(w);
    const fp = 'contentHash/v1:' + '0'.repeat(32);
    const mk = (n) => ({ 版: '1', 候補: Array.from({ length: n }, (_, i) => ({ 識別: String(i).padStart(16, '0'), 番号: i + 1, 種類: 'つながりの案', 上流のキー: `U${i}`, 下流のキー: `D${i}`, 上流の指紋: fp, 下流の指紋: fp, 根拠: 'a:1 x' })) });
    const run = (n, extra = []) => { fs.writeFileSync(path.join(w.tmp, '承認の候補.json'), JSON.stringify(mk(n))); return sh('decide-ask-mode.mjs', [w.tmp, ...extra]); };
    assert.equal(run(0).status, 5);
    assert.equal(JSON.parse(must(run(4)).stdout).聞き方, '4件まで');
    assert.equal(JSON.parse(must(run(10)).stdout).聞き方, '5件から10件');
    const big = JSON.parse(must(run(23)).stdout);
    assert.equal(big.聞き方, '11件以上');
    assert.deepEqual(big.質問の文の一覧.map((q) => q.組の番号), [1, 2, 3]);
    assert.ok(big.質問の文の一覧[0].質問の文.includes('**候補-10**') && !big.質問の文の一覧[0].質問の文.includes('**候補-11**'));
    const again = JSON.parse(must(run(23, ['--候補', '3,5'])).stdout);
    assert.deepEqual(again.質問の文の一覧.map((q) => q.組の番号), [4]);
    assert.equal(run(23, ['--候補', '99']).status, 2);
    // 上流に無いの候補は、上流のキーを null にし、下流のキーに記載を置く。質問の文は、上流の記載を「なし」と書く
    const text = readJson(path.join(w.tmp, '記載の一覧の下書き.json')).記載[0];
    const noUp = { 版: '1', 候補: [{ 識別: '0'.repeat(16), 番号: 1, 種類: '上流に無い', 上流のキー: null, 下流のキー: text.キー, 上流の指紋: null, 下流の指紋: text.中身の指紋, 根拠: 'a:1 x' }] };
    fs.writeFileSync(path.join(w.tmp, '承認の候補.json'), JSON.stringify(noUp));
    const q = JSON.parse(must(sh('decide-ask-mode.mjs', [w.tmp])).stdout).質問の文の一覧[0].質問の文;
    assert.ok(q.includes('- 上流の記載: なし') && q.includes(`- 下流の記載: ${text.キー} ${text.中身}`), q);
  } finally { w.cleanup(); }
});
