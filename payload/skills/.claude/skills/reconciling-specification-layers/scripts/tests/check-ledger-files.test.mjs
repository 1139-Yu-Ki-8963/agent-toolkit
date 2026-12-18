#!/usr/bin/env node
// 目的: check-ledger-files.mjs が、仕様のトレーサビリティのフォルダの 4 つの JSON が形とつながりに合うときに 0、ファイルがない、形が違う、つながりが仕様のトレーサビリティにないキーを指す、キーが重複するときに 1、引数の誤りで 2 を返すかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/ の文書
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { mkTmp, prepare, rewrite, runNode } from './ledger-fixture.mjs';

test('check-ledger-files.mjs は、合う仕様のトレーサビリティで 0、外れで 1、引数の誤りで 2 を返す', { skip: AJV_SKIP }, () => {
  const tmp = mkTmp('check-ledger-files');
  try {
    const { ledger } = prepare(tmp);
    assert.equal(runNode('check-ledger-files.mjs', [ledger]).status, 0);
    const edit = (name, fn) => rewrite(path.join(ledger, name), (t) => JSON.stringify(fn(JSON.parse(t)), null, 2));
    const saved = new Map(fs.readdirSync(ledger).map((n) => [n, fs.readFileSync(path.join(ledger, n), 'utf8')]));
    const restore = () => { for (const [n, t] of saved) fs.writeFileSync(path.join(ledger, n), t); };
    edit('つながり.json', (j) => { j.つながり[0].下流のキー = 'X-99'; return j; });
    const r1 = runNode('check-ledger-files.mjs', [ledger]);
    assert.equal(r1.status, 1);
    assert.match(r1.stderr, /X-99/);
    restore();
    edit('つながり.json', (j) => { j.上流に無いと承認したもの.push({ 識別: 'c'.repeat(16), 番号: 'U001', 下流のキー: 'Z-99', 下流の指紋: 'contentHash/v1:' + '0'.repeat(32) }); return j; });
    const r1b = runNode('check-ledger-files.mjs', [ledger]);
    assert.equal(r1b.status, 1, '上流に無いと承認したものが、仕様のトレーサビリティにないキーを指す');
    assert.match(r1b.stderr, /Z-99/);
    restore();
    edit('記載の一覧.json', (j) => { j.記載.push({ ...j.記載[0] }); return j; });
    assert.match(runNode('check-ledger-files.mjs', [ledger]).stderr, /重複/);
    restore();
    edit('承認の記録.json', (j) => { delete j.承認[0].決めた人; return j; });
    assert.equal(runNode('check-ledger-files.mjs', [ledger]).status, 1, '形が違う');
    restore();
    fs.rmSync(path.join(ledger, 'つながり.json'));
    assert.match(runNode('check-ledger-files.mjs', [ledger]).stderr, /つながり.json がない/);
    // 仕様のトレーサビリティを作ったあとに文書の根拠の行が変わっても、止めず、注記を標準エラーに出す
    const tmp2 = mkTmp('check-ledger-files-doc');
    try {
      const p2 = prepare(tmp2, { mutateDocs: (d) => rewrite(path.join(d, '要件/貸出業務.md'), (t) => t.replace('| R-01 |', '| R-01 変更 |').replace('R-01 変更', 'R-1')) });
      const r2 = runNode('check-ledger-files.mjs', [p2.ledger]);
      assert.equal(r2.status, 0, r2.stderr);
      assert.match(r2.stderr, /注記: 文書の読み方の設定の根拠が、今の文書と合わない/);
    } finally { fs.rmSync(tmp2, { recursive: true, force: true }); }
    assert.equal(runNode('check-ledger-files.mjs', []).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
