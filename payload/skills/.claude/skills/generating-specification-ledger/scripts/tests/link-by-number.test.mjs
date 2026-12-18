#!/usr/bin/env node
// 目的: link-by-number.mjs が、下流の記載が書いた上流の番号から 8 件のつながりを作り、上流にない番号の参照を一覧に出すかを確かめる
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

test('link-by-number', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    firstHalf(w);
    const r = JSON.parse(must(sh('link-by-number.mjs', [w.tmp])).stdout);
    assert.equal(r.番号のつながりの件数, 8);
    assert.deepEqual(r.参照先がない番号, []);
    const l = readJson(path.join(w.tmp, 'つながりの下書き.json')).つながり;
    assert.ok(l.every((x) => x.出どころ === '番号'));
    assert.deepEqual(l.map((x) => x.番号), l.map((_, i) => `L${String(i + 1).padStart(3, '0')}`), '通し番号は L001 から');
    assert.ok(l.some((x) => x.上流のキー === 'R-01' && x.下流のキー === 'B-01'));
    fs.writeFileSync(path.join(w.base, '基本設計/返却.md'), fs.readFileSync(path.join(w.base, '基本設計/返却.md'), 'utf8').replace('根拠: R-03', '根拠: R-99'));
    firstHalf(w);
    assert.deepEqual(JSON.parse(must(sh('link-by-number.mjs', [w.tmp])).stdout).参照先がない番号, [{ 下流のキー: 'B-04', 文書の番号: 'R-99' }]);
    assert.equal(sh('link-by-number.mjs').status, 2);
  } finally { w.cleanup(); }
});
