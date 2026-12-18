#!/usr/bin/env node
// 目的: read-current-entries.mjs が、仕様のトレーサビリティの設定で今の文書を記載に読み直し、消えた文書で止まらず消えた文書として一覧にし、読めない資料を一覧にし、入力のハッシュを残し、基準のフォルダがないときに 1 で止まるかを確かめる
// 引数: なし
// 読むもの: tests/loan-sample/ の文書
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { mkTmp, prepare, runNode } from './ledger-fixture.mjs';

test('read-current-entries.mjs は、記載、読めなかった資料、消えた文書、入力のハッシュを今の記載.json に書く', { skip: AJV_SKIP }, () => {
  const tmp = mkTmp('read-current-entries');
  try {
    const { docs, ledger, q } = prepare(tmp);
    fs.rmSync(path.join(docs, '詳細設計/貸出/返却処理.md'));
    const r = runNode('read-current-entries.mjs', [ledger, q]);
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(fs.readFileSync(path.join(q, '今の記載.json'), 'utf8'));
    assert.equal(j.記載.filter((e) => e.工程 === '詳細設計').length, 3, '消えた文書の記載は入らない');
    assert.deepEqual(j.読めなかった資料.map((x) => x.パス), ['基本設計/画面一覧.xlsx']);
    assert.deepEqual(j.消えた文書, []);
    assert.ok(j.入力のハッシュ.some((h) => h.パス.endsWith('記載の一覧.json')), '仕様のトレーサビリティのフォルダのファイルのハッシュを持つ');
    assert.ok(j.入力のハッシュ.some((h) => h.パス.endsWith('貸出業務.md')));
    // 設定が文書として指す場所そのものがなくなったときは、消えた文書に入る
    fs.rmSync(path.join(docs, '要件'), { recursive: true });
    assert.equal(runNode('read-current-entries.mjs', [ledger, q]).status, 0);
    const j2 = JSON.parse(fs.readFileSync(path.join(q, '今の記載.json'), 'utf8'));
    assert.deepEqual(j2.消えた文書, ['要件']);
    assert.equal(j2.記載.filter((e) => e.工程 === '要件').length, 0);
    fs.rmSync(docs, { recursive: true });
    const r3 = runNode('read-current-entries.mjs', [ledger, q]);
    assert.equal(r3.status, 1);
    assert.match(r3.stderr, /基準のフォルダ/);
    assert.equal(runNode('read-current-entries.mjs', []).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
