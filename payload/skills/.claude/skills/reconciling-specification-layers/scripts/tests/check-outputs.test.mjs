#!/usr/bin/env node
// 目的: check-outputs.mjs が、書いた結果のフォルダが形と件数に合うときに 0、ファイルがない、件数が合わない、HTML が外のファイルを読むときに 1、引数の誤りで 2 を返すかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/ の文書
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { inspect, mkTmp, rewrite, runNode } from './ledger-fixture.mjs';

test('check-outputs.mjs は、合う結果で 0、食い違いで 1、引数の誤りで 2 を返す', { skip: AJV_SKIP }, () => {
  const tmp = mkTmp('check-outputs');
  try {
    const { q } = inspect(tmp, { mutateDocs: (d) => rewrite(path.join(d, '基本設計/貸出.md'), (t) => t.replace('14 日後', '30 日後')) });
    const out = path.join(tmp, '検査');
    assert.equal(runNode('write-results.mjs', [q, out, '2026-12-18-110000']).status, 0);
    const dir = path.join(out, '2026-12-18-110000');
    assert.equal(runNode('check-outputs.mjs', [dir]).status, 0);
    const html = path.join(dir, '検査の報告.html');
    const saved = fs.readFileSync(html, 'utf8');
    fs.appendFileSync(html, '<link rel="stylesheet" href="x.css">');
    assert.match(runNode('check-outputs.mjs', [dir]).stderr, /外のファイルを読む/);
    fs.writeFileSync(html, saved);
    // 今の文書にある記載の指摘の引用が、文書のその行にないときは、check-links.mjs の外れとして出る
    const resultPath = path.join(dir, '検査の結果.json');
    const savedResult = fs.readFileSync(resultPath, 'utf8');
    const j = JSON.parse(savedResult);
    j.指摘.find((f) => f.今の文書にある).引用 = 'この行にない文';
    fs.writeFileSync(resultPath, JSON.stringify(j, null, 2));
    const q1 = runNode('check-outputs.mjs', [dir]);
    assert.equal(q1.status, 1);
    assert.match(q1.stderr, /行に引用がない/);
    // 識別が重なるときは外れ
    const k = JSON.parse(savedResult);
    k.指摘[1].識別 = k.指摘[0].識別;
    fs.writeFileSync(resultPath, JSON.stringify(k, null, 2));
    assert.match(runNode('check-outputs.mjs', [dir]).stderr, /識別が重なる/);
    fs.writeFileSync(resultPath, savedResult);
    rewrite(path.join(dir, '検査の結果.json'), (t) => t.replace('"ずれ": 2', '"ずれ": 1'));
    const r = runNode('check-outputs.mjs', [dir]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /件数/);
    fs.rmSync(html);
    assert.match(runNode('check-outputs.mjs', [dir]).stderr, /検査の報告.html がない/);
    assert.equal(runNode('check-outputs.mjs', []).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
