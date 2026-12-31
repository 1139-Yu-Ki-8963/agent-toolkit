#!/usr/bin/env node
// 目的: 決まり/補った版の確かめ.sql の確かめ(元の結果の書き換え、回数の式、出どころ、依頼の画面の抜け)が外れを 1 で返すことを、決まり/補った版.sql が書いた補った版で確かめる(補った版.test.mjs と同じ入力の作り方)
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/補った版.sql、../決まり/補った版の確かめ.sql、../inventory-file.mjs、../make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

test('確かめは、元の結果の引用の一覧と画面の測定の番号の書き換えと、プロジェクトにない引用を外れにする', { skip: AJV_SKIP }, () => {
  const s = setup();
  assert.equal(build(s).status, 0);
  const f = path.join(s.out, '画面の見た目の現状調査結果.json');
  const text = fs.readFileSync(f, 'utf8');
  const change = (fn) => { const d = JSON.parse(text); fn(d); fs.writeFileSync(f, JSON.stringify(d)); return checkAugmented(s, '/orders/search', '/nobody/zone'); };
  assert.equal(change(() => {}).status, 0);
  assert.match(change((d) => { d.引用の一覧[0].内容の番号 = 'q-0000000000000000'; }).stderr, /引用の一覧 の先頭が、元の結果の引用の一覧と違う/);
  assert.match(change((d) => { d.画面の測定.測った画面[0].内容の番号 = 's-0000000000000000'; }).stderr, /画面の測定 の id か内容の番号/);
  fs.writeFileSync(path.join(s.project, 'docs/auth.md'), '');
  const lost = change(() => {});
  assert.equal(lost.status, 1);
  assert.match(lost.stderr, /\/引用の一覧\/\d+\//);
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
