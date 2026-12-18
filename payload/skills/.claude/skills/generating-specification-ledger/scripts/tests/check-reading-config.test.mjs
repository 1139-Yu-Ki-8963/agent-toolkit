#!/usr/bin/env node
// 目的: check-reading-config.mjs が、見本の設定を通し、捕獲グループがない書き方、記載に当たらない書き方、文書にない引用、要件の上流の書き方が「なし」でない設定を外れにするかを確かめる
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

test('check-reading-config', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(INPUT, '文書の読み方の設定.json'), 'utf8'));
    cfg.基準のフォルダ = w.base;
    const p = path.join(w.root, 'c.json');
    const run = (c) => { fs.writeFileSync(p, JSON.stringify(c)); return sh('check-reading-config.mjs', [p]); };
    assert.equal(run(cfg).status, 0);
    const mut = (f) => { const c = JSON.parse(JSON.stringify(cfg)); f(c); return run(c); };
    assert.equal(mut((c) => { c.工程[0].番号の書き方 = '^R-\\d+'; }).status, 1, '捕獲グループがない');
    assert.equal(mut((c) => { c.工程[0].番号の書き方 = '^(X-\\d+)'; }).status, 1, '記載に当たらない');
    assert.equal(mut((c) => { c.工程[1].根拠[0].引用 = '文書にない文'; }).status, 1, '引用が文書にない');
    assert.equal(mut((c) => { c.工程[0].上流の番号の書き方 = '(R-\\d+)'; }).status, 1, '要件は「なし」');
    assert.equal(mut((c) => { c.工程[2].上流の番号の書き方 = 'なし'; c.工程[2].根拠.pop(); }).status, 0, '上流の参照がない工程は「なし」で通る');
    assert.equal(mut((c) => { c.工程[2].番号の書き方 = 'なし'; }).status, 0, '番号がない工程は「なし」で通る');
    assert.equal(mut((c) => { c.工程[2].上流の番号の書き方 = '決まらない'; c.工程[2].根拠.pop(); }).status, 1, '「決まらない」は止まる');
    assert.equal(mut((c) => { c.工程[1].番号の書き方 = '決まらない'; }).status, 1, '番号の書き方の「決まらない」も止まる');
    assert.equal(sh('check-reading-config.mjs').status, 2);
  } finally { w.cleanup(); }
});
