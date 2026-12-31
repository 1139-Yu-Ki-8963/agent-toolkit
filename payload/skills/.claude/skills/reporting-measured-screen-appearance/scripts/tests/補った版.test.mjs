#!/usr/bin/env node
// 目的: 決まり/補った版.sql の、補った版の作り(元を書き換えない、画面の測定の欄、写真の置き場)と、コマンドの終了コード(書いた 0、元の結果が形に合わない 1、引数の誤り 2)を、決まり/補った版の確かめ.sql の確かめと合わせて確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/補った版.sql、../決まり/補った版の確かめ.sql、../make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sampleInventory } from '../make-sample.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { build, checkAugmented, setup } from './augmented-base.mjs';


test('補った版を新しいフォルダに書き、写真を写し、元の結果を書き換えない。確かめも合格する', { skip: AJV_SKIP }, () => {
  const s = setup();
  const r = build(s);
  assert.equal(r.status, 0, r.stderr);
  const next = JSON.parse(fs.readFileSync(path.join(s.out, '画面の見た目の現状調査結果.json'), 'utf8'));
  assert.equal(next.画面の測定.版, 'screenMeasure/v1');
  assert.equal(next.画面の測定.元の結果のフォルダ, 'design-inventory-results/2026-01-01-0000');
  assert.equal(next.画面の測定.測った画面.length, 1);
  assert.match(next.画面の測定.測った画面[0].写真, /^画面の写真\/001-orders-search\.png$/);
  assert.ok(fs.existsSync(path.join(s.out, next.画面の測定.測った画面[0].写真)));
  assert.equal(fs.readFileSync(path.join(s.out, '.gitignore'), 'utf8'), '*\n');
  const c = checkAugmented(s, '/orders/search', '/nobody/zone');
  assert.equal(c.status, 0, c.stderr);
  // 元のフォルダに 1 字書くと、確かめが外れる
  fs.appendFileSync(path.join(s.orig, '画面の見た目の現状調査結果.html'), ' ');
  const c2 = checkAugmented(s, '/orders/search', '/nobody/zone');
  assert.equal(c2.status, 1);
  assert.match(c2.stderr, /元の結果の HTML が書き換わっている/);
});

test('確かめは、回数の式、出どころ、依頼の画面の抜けを外れにする', { skip: AJV_SKIP }, () => {
  const s = setup();
  assert.equal(build(s).status, 0);
  const f = path.join(s.out, '画面の見た目の現状調査結果.json');
  const next = JSON.parse(fs.readFileSync(f, 'utf8'));
  next.値.色[0].回数 += 1;
  next.値.色[1].出どころ = ['ファイル'];
  fs.writeFileSync(f, JSON.stringify(next));
  const c = checkAugmented(s, '/orders/search', '/nobody/zone', '/extra');
  assert.equal(c.status, 1);
  assert.match(c.stderr, /回数/);
  assert.match(c.stderr, /出どころ/);
  assert.match(c.stderr, /\/extra が.*0 回/);
});

test('古い形の元の結果は、流し直す案内を出して 1 で止まる', { skip: AJV_SKIP }, () => {
  const s = setup();
  fs.writeFileSync(path.join(s.orig, '画面の見た目の現状調査結果.json'), JSON.stringify(sampleInventory()));
  const r = build(s);
  assert.equal(r.status, AJV_SKIP ? 2 : 1);
  if (!AJV_SKIP) assert.match(r.stderr, /^理由: .+古い形.+\nユーザーが次にすること: .*流し直す/);
  assert.equal(fs.existsSync(s.out), false);
});

test('結果のフォルダが既にあるときは 1、引数が足りないときは 2 で、理由を標準エラーに出す', { skip: AJV_SKIP }, () => {
  const s = setup();
  assert.equal(build().status, 2);
  assert.equal(build(s).status, AJV_SKIP ? 2 : 0);
  if (!AJV_SKIP) {
    const again = build(s);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /理由: /);
    assert.match(again.stderr, /ユーザーが次にすること: /);
  }
});
