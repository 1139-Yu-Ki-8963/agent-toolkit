#!/usr/bin/env node
// 目的: check-piece.mjs が、見出しの分け方の結果の JSON を、形のファイルでの外れ、目次の見出しとの食い違い、分け方「決まらない」の 3 つについて、終了コード 1、1、3 で止め、合うときに 0 を返すことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../check-piece.mjs、../../references/見出しの分け方の形.schema.json、../../references/目次の形.schema.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-piece.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-piece-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, obj) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(obj)); return p; };
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const toc = () => put('目次.json', { ファイル: [{ パス: 'a.md', 行の数: 5, 見出し: [
  { 行の範囲: '1-2', 深さ: 1, 名前: '題', 流れの語: false },
  { 行の範囲: '3-5', 深さ: 2, 名前: '本文', 流れの語: true },
] }] });
const rows = () => [
  { ファイル: 'a.md', 見出し: '題', 行の範囲: '1-2', 分け方: '参照', 決め手になった文: '題だけ' },
  { ファイル: 'a.md', 見出し: '本文', 行の範囲: '3-5', 分け方: '範囲', 決め手になった文: '流れを書く' },
];
const split = (name, r) => put(name, { 確かめる範囲: '流れを通す', 見出しの分け方: r });

test('目次の見出しと 1 行ずつ対応する見出しの分け方は、問題なしになる', { skip: AJV_SKIP }, () => {
  const r = run(split('h.json', rows()), toc());
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith('問題なし:'));
});
test('目次の見出しに 1 行がないとき、目次にない見出しがあるとき、欄の場所とともに終了コード 1 で出す', { skip: AJV_SKIP }, () => {
  const lack = run(split('h2.json', rows().slice(0, 1)), toc());
  assert.equal(lack.status, 1);
  assert.ok(lack.stderr.includes('目次の見出しに 1 行がない') && lack.stderr.includes('ユーザーが次にすること:'));
  const extra = rows();
  extra[1]['見出し'] = '本文でない';
  assert.ok(run(split('h3.json', extra), toc()).stderr.includes('目次にない見出しである'));
});
test('形のファイルに合わない結果(欄の抜け、決まった値の外れ)は、終了コード 1 で、欄の場所を出す', { skip: AJV_SKIP }, () => {
  const bad = rows();
  bad[0]['分け方'] = '特別';
  delete bad[1]['決め手になった文'];
  const r = run(split('h4.json', bad), toc());
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('/見出しの分け方/0/分け方') && r.stderr.includes('/見出しの分け方/1/決め手になった文'));
});
test('分け方に「決まらない」があるとき、終了コード 3 を返す', { skip: AJV_SKIP }, () => {
  const unsure = rows();
  unsure[1]['分け方'] = '決まらない';
  const r = run(split('h5.json', unsure), toc());
  assert.equal(r.status, 3);
  assert.ok(r.stderr.includes('決まらない'));
});
test('引数の誤りは終了コード 2 を返す', () => {
  assert.equal(run().status, 2);
  assert.equal(run('x.json').status, 2);
});
