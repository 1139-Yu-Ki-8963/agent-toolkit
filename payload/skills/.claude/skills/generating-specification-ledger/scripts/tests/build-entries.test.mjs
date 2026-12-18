#!/usr/bin/env node
// 目的: build-entries.mjs が、記載の件数と状態(新しく出た、変わらない、変わった)、なくなった記載、変わったかもしれない組を出し、文書のハッシュを書き、重複した番号で終了コード 1 になるかを確かめる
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

test('build-entries', { skip: AJV_SKIP }, () => {
  const w = mkWork();
  try {
    const r = firstHalf(w);
    assert.equal(r.使えなくなった承認の件数, 0);
    const l = readJson(path.join(w.tmp, '記載の一覧の下書き.json'));
    assert.equal(l.記載.length, 19);
    assert.equal(l.読めなかった資料.length, 1);
    assert.ok(l.記載.every((e, i) => /^[0-9a-f]{16}$/.test(e.識別) && e.番号 === `E${String(i + 1).padStart(3, '0')}`), '識別は 16 桁、番号は E001 からの通し番号');
    assert.equal(l.記載.find((e) => e.キー === 'R-01').文書の番号, 'R-01', '文書にある番号は「文書の番号」に持つ');
    assert.equal(l.記載.filter((e) => e.文書の番号 === null).length, 7, '番号の無い記載は文書の番号が null');
    assert.equal(readJson(path.join(w.tmp, '文書のハッシュ.json')).ハッシュ.length, 6);
    const d1 = build(w, 'なし', '2026-12-18-100000');
    fs.writeFileSync(path.join(w.base, '要件/貸出業務.md'), fs.readFileSync(path.join(w.base, '要件/貸出業務.md'), 'utf8').replace('14 日とする', '21 日とする'));
    firstHalf(w, d1);
    const n = readJson(path.join(w.tmp, '記載の一覧の下書き.json'));
    assert.equal(n.記載.find((e) => e.キー === 'R-02').前の回と比べた状態, '変わった');
    assert.equal(n.記載.filter((e) => e.前の回と比べた状態 === '変わらない').length, 18);
    fs.appendFileSync(path.join(w.base, '要件/貸出業務.md'), '\n| R-01 | 同じ番号 | |\n');
    const dup = sh('build-entries.mjs', [w.tmp, 'なし']);
    assert.equal(dup.status, 1);
    assert.ok(dup.stderr.includes('R-01'));
    assert.equal(sh('build-entries.mjs').status, 2);
  } finally { w.cleanup(); }
});
