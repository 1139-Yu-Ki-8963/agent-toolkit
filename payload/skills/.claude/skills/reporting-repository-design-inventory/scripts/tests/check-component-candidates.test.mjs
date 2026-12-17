#!/usr/bin/env node
// 目的: check-component-candidates.mjs が、部品の候補の JSON の形の違いと、引用がそのファイルのその行にない候補を、終了コード 1 と直し方つきの標準エラーで止め、1 段目と重なる候補を外し、残った候補に番号を付けることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-component-candidates.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect } from '../collect-inventory.mjs';
import { CANDIDATES, writeFixture, writeMechanismFixture } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const project = writeMechanismFixture(writeFixture(path.join(tmp, 'p')));
const results = path.join(tmp, 'results');
fs.mkdirSync(results);
fs.writeFileSync(path.join(results, '画面の見た目の現状調査結果.json'), JSON.stringify(collect(project, '2026-01-15T09:00')));
const [good] = CANDIDATES.候補;
const run = (data) => {
  const f = path.join(tmp, '部品の候補.json');
  fs.writeFileSync(f, JSON.stringify(data));
  fs.rmSync(path.join(tmp, '確かめた部品の候補.json'), { force: true });
  const r = spawnSync(process.execPath, [path.join(HERE, '..', 'check-component-candidates.mjs'), f, project, results], { encoding: 'utf8' });
  return { r, out: r.status === 0 ? JSON.parse(fs.readFileSync(path.join(tmp, '確かめた部品の候補.json'), 'utf8')) : null };
};

test('合う候補は番号 1 から付けて残し、件数を標準出力に出す', { skip: AJV_SKIP }, () => {
  const { r, out } = run({ 候補: [good] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 確かめに合った候補の件数: 1, 外した候補の件数: 0 });
  assert.equal(out.候補[0].番号, 1);
});

test('候補が 0 件でも、終了コード 0 で、件数は 0', { skip: AJV_SKIP }, () => {
  const { r } = run({ 候補: [] });
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).確かめに合った候補の件数, 0);
});

test('引用がその行にない候補は、終了コード 1 で止め、標準エラーに場所と直し方を出す(確かめた部品の候補.json は書かない)', { skip: AJV_SKIP }, () => {
  const { r, out } = run({ 候補: [{ ...good, 引用: 'ない文' }, good] });
  assert.equal(r.status, 1);
  assert.equal(out, null);
  assert.match(r.stderr, /^理由: .+\/候補\/0\/引用.+\nユーザーが次にすること: .+/);
  assert.equal(fs.existsSync(path.join(tmp, '確かめた部品の候補.json')), false);
});

test('1 段目と同じ場所の候補、同じ作りの名前の候補、調べた範囲にないファイルの候補を外す', { skip: AJV_SKIP }, () => {
  const { r, out } = run({ 候補: [
    { ...good, 名前: 'button', ファイル: 'src/order.html', 行: 8, 引用: '<button class="btn">' },
    { ...good, 名前: 'ui_input[type=text]', 行: 2, 引用: "const el = document.createElement('div');" },
    { ...good, ファイル: 'docs/mock.html', 行: 1, 引用: '<button class="mock">モック</button>' },
    good,
  ] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out.候補.length, 1);
  assert.deepEqual(out.外した候補.map((x) => x.理由), ['1 段目で集めた部品と同じ場所', '1 段目で集めた部品と同じ作りの名前', 'ファイルが調べた範囲にない']);
});

test('形が違う JSON は、終了コード 1 と標準エラーの 2 行(欄の場所と直し方を持つ)', { skip: AJV_SKIP }, () => {
  for (const bad of [{ 候補: [{ 名前: 'div' }] }, { 候補: [{ ...good, 名前: '.toast' }] }, { 候補: [{ ...good, 行: 0 }] }, { 余り: 1, 候補: [] }, { 候補: [{ ...good, 引用: '' }] }]) {
    const { r } = run(bad);
    assert.equal(r.status, 1, JSON.stringify(bad));
    assert.match(r.stderr, /^理由: .+直し方.+\nユーザーが次にすること: .+/);
  }
  const { r } = run([]);
  assert.equal(r.status, 1);
});

test('引数が足りないときは、終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'check-component-candidates.mjs')]).status, 2);
});
