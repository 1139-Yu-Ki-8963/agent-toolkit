#!/usr/bin/env node
// 目的: show-approvals.mjs が、承認の結果を候補ごとの塊で出し、候補が 0 件のときは決まった 1 行を出すかを確かめる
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

test('show-approvals', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    build(w, 'なし', '2026-12-18-100000');
    const out = must(sh('show-approvals.mjs', [path.join(w.tmp, '承認の結果.json'), path.join(w.tmp, '承認の候補.json')])).stdout;
    assert.ok(out.startsWith('**候補-1**\n- 種類: ') && out.includes('- 答え: 承認') && out.includes('- 決めた人: 鈴木'), out);
    assert.equal(out.split('\n\n').length, 6);
    // 上流のキーが null の候補(上流に無い)は、上流のキーを「なし」と書く
    const cands = readJson(path.join(w.tmp, '承認の候補.json'));
    cands.候補[0] = { ...cands.候補[0], 種類: '上流に無い', 上流のキー: null, 上流の指紋: null };
    fs.writeFileSync(path.join(w.tmp, '承認の候補.json'), JSON.stringify(cands));
    assert.ok(must(sh('show-approvals.mjs', [path.join(w.tmp, '承認の結果.json'), path.join(w.tmp, '承認の候補.json')])).stdout.includes('- 上流のキー: なし'));
    fs.writeFileSync(path.join(w.tmp, '承認の結果.json'), JSON.stringify({ 版: '1', 決めた人: '名乗りなし', 決めた日: '2026-12-18', 結果: [] }));
    assert.equal(must(sh('show-approvals.mjs', [path.join(w.tmp, '承認の結果.json'), path.join(w.tmp, '承認の候補.json')])).stdout.trim(), '承認する候補はありませんでした。');
    assert.equal(sh('show-approvals.mjs').status, 2);
  } finally { w.cleanup(); }
});
