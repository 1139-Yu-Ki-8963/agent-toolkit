#!/usr/bin/env node
// 目的: check-augmented.mjs の確かめ(元の結果の書き換え、回数の式、出どころ、依頼の画面の抜け)が外れを 1 で返すことを、build-augmented.mjs が書いた補った版で確かめる(build-augmented.test.mjs と同じ入力の作り方)
// 引数: なし(node --test で実行する)
// 読むもの: ../build-augmented.mjs、../check-augmented.mjs、../inventory-file.mjs、../make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TINY_PNG, sampleInventory, sampleMeasured } from '../make-sample.mjs';
import { packInventory } from '../inventory-file.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const run = (script, ...args) => spawnSync(process.execPath, [path.join(HERE, '..', script), ...args], { encoding: 'utf8' });
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-augmented-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

// 元の結果のフォルダ、一時フォルダ(測定の一覧と測定の JSON と写真)、結果のフォルダを作る
function setup() {
  const root = fs.mkdtempSync(path.join(tmp, 'p-'));
  const project = path.join(root, 'project');
  const orig = path.join(project, 'design-inventory-results', '2026-01-01-0000');
  fs.mkdirSync(orig, { recursive: true });
  fs.writeFileSync(path.join(orig, '画面の見た目の現状調査結果.json'), `${JSON.stringify(packInventory(sampleInventory()), null, 2)}\n`);
  // 見本の引用がある、プロジェクトのファイル
  for (const [rel, text] of [['app/css/main.css', '/* 1 */\nbody {\n  color: #333333;\n  font-size: 14px;\n}\n'], ['docs/auth.md', '# 権限\n\n## 店員\n\n- 店員は、注文の検索(/orders/search)を開ける。\n']]) {
    fs.mkdirSync(path.dirname(path.join(project, rel)), { recursive: true });
    fs.writeFileSync(path.join(project, rel), text);
  }
  fs.writeFileSync(path.join(orig, '画面の見た目の現状調査結果.html'), '<p>元の報告</p>\n');
  const temp = path.join(root, 'temp');
  fs.mkdirSync(path.join(temp, '測定'), { recursive: true });
  const m = sampleMeasured();
  const list = { 測った画面: [], 測れなかった画面: m.測れなかった画面 };
  m.測った画面.forEach((s, i) => {
    const name = `測定/00${i + 1}-${s.利用者.名前}`;
    fs.writeFileSync(path.join(temp, `${name}.json`), JSON.stringify({ 版: 'screenMeasure/v1', 画面のパス: s.画面のパス, 利用者: s.利用者.名前, 開いたか: true, 理由: null, 最終のパス: s.最終のパス, 応答の状態: 200, 幅: s.幅, 高さ: s.高さ, 写真: null, 要素: s.要素 }));
    fs.writeFileSync(path.join(temp, `${name}.png`), TINY_PNG);
    const { 要素, 写真ファイル, ...rest } = s;
    list.測った画面.push({ ...rest, 測った要素の数: s.要素.length, 結果ファイル: `${name}.json`, 写真ファイル: `${name}.png` });
  });
  fs.writeFileSync(path.join(temp, '測定の一覧.json'), JSON.stringify(list));
  fs.writeFileSync(path.join(temp, '元の結果の指紋.json'), JSON.stringify({ json: sha(path.join(orig, '画面の見た目の現状調査結果.json')), html: sha(path.join(orig, '画面の見た目の現状調査結果.html')), フォルダ: orig }));
  return { project, orig, temp, out: path.join(project, 'design-inventory-results', '2026-01-01-0001') };
}

test('補った版を新しいフォルダに書き、写真を写し、元の結果を書き換えない。確かめも合格する', { skip: AJV_SKIP }, () => {
  const s = setup();
  const r = run('build-augmented.mjs', s.orig, s.temp, s.out, '2026-01-01T00:01:00');
  assert.equal(r.status, 0, r.stderr);
  const next = JSON.parse(fs.readFileSync(path.join(s.out, '画面の見た目の現状調査結果.json'), 'utf8'));
  assert.equal(next.画面の測定.版, 'screenMeasure/v1');
  assert.equal(next.画面の測定.元の結果のフォルダ, 'design-inventory-results/2026-01-01-0000');
  assert.equal(next.画面の測定.測った画面.length, 1);
  assert.match(next.画面の測定.測った画面[0].写真, /^画面の写真\/001-orders-search\.png$/);
  assert.ok(fs.existsSync(path.join(s.out, next.画面の測定.測った画面[0].写真)));
  assert.equal(fs.readFileSync(path.join(s.out, '.gitignore'), 'utf8'), '*\n');
  const c = run('check-augmented.mjs', s.out, s.orig, s.temp, s.project, '/orders/search', '/nobody/zone');
  assert.equal(c.status, 0, c.stderr);
  // 元のフォルダに 1 字書くと、確かめが外れる
  fs.appendFileSync(path.join(s.orig, '画面の見た目の現状調査結果.html'), ' ');
  const c2 = run('check-augmented.mjs', s.out, s.orig, s.temp, s.project, '/orders/search', '/nobody/zone');
  assert.equal(c2.status, 1);
  assert.match(c2.stderr, /元の結果の HTML が書き換わっている/);
});

test('確かめは、回数の式、出どころ、依頼の画面の抜けを外れにする', { skip: AJV_SKIP }, () => {
  const s = setup();
  assert.equal(run('build-augmented.mjs', s.orig, s.temp, s.out, '2026-01-01T00:01:00').status, 0);
  const f = path.join(s.out, '画面の見た目の現状調査結果.json');
  const next = JSON.parse(fs.readFileSync(f, 'utf8'));
  next.値.色[0].回数 += 1;
  next.値.色[1].出どころ = ['ファイル'];
  fs.writeFileSync(f, JSON.stringify(next));
  const c = run('check-augmented.mjs', s.out, s.orig, s.temp, s.project, '/orders/search', '/nobody/zone', '/extra');
  assert.equal(c.status, 1);
  assert.match(c.stderr, /回数/);
  assert.match(c.stderr, /出どころ/);
  assert.match(c.stderr, /\/extra が.*0 回/);
});

test('確かめは、元の結果の引用の一覧と画面の測定の番号の書き換えと、プロジェクトにない引用を外れにする', { skip: AJV_SKIP }, () => {
  const s = setup();
  assert.equal(run('build-augmented.mjs', s.orig, s.temp, s.out, '2026-01-01T00:01:00').status, 0);
  const f = path.join(s.out, '画面の見た目の現状調査結果.json');
  const text = fs.readFileSync(f, 'utf8');
  const change = (fn) => { const d = JSON.parse(text); fn(d); fs.writeFileSync(f, JSON.stringify(d)); return run('check-augmented.mjs', s.out, s.orig, s.temp, s.project, '/orders/search', '/nobody/zone'); };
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
  assert.equal(run('build-augmented.mjs').status, 2);
  assert.equal(run('build-augmented.mjs', s.orig, s.temp, s.out, '2026-01-01T00:01:00').status, AJV_SKIP ? 2 : 0);
  if (!AJV_SKIP) {
    const again = run('build-augmented.mjs', s.orig, s.temp, s.out, '2026-01-01T00:01:00');
    assert.equal(again.status, 1);
    assert.match(again.stderr, /理由: /);
    assert.match(again.stderr, /ユーザーが次にすること: /);
  }
});
