#!/usr/bin/env node
// 目的: check-piece.mjs が、AI が決めた結果の JSON の欄、型、決まった値の外れを、種類ごとに見つけることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../check-piece.mjs、受注の見本/部分-結合.json、受注の見本/業務の資料/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-piece.mjs');
const part = JSON.parse(fs.readFileSync(path.join(here, '受注の見本', '部分-結合.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-piece-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (name, obj) => { const p = path.join(tmp, name); fs.writeFileSync(p, JSON.stringify(obj)); return p; };
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('見本の部分の JSON から取った 3 種類の結果は、問題なしになる', () => {
  assert.equal(run('候補', put('c.json', { 読んだ範囲: part['読んだ範囲'], 目録: [] })).status, 0);
  assert.equal(run('シナリオ', put('s.json', { シナリオ: part['シナリオ'], 仮に決めた点: part['仮に決めた点'] })).status, 0);
  assert.equal(run('覆うべきもの', put('v.json', { 覆うべきもの: part['覆うべきもの'], 足りない箇所: part['足りない箇所'] })).status, 0);
});
test('欄の抜けと決まった値の外れを、欄の場所とともに終了コード 1 で出す', () => {
  const bad = JSON.parse(JSON.stringify(part['シナリオ']));
  bad[0]['種類'] = '特別';
  delete bad[0]['担い手'];
  const r = run('シナリオ', put('bad.json', { シナリオ: bad, 仮に決めた点: [] }));
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('シナリオ[0].種類') && r.stderr.includes('シナリオ[0].担い手') && r.stderr.includes('ユーザーが次にすること:'));
  const miss = JSON.parse(JSON.stringify(part['足りない箇所']));
  miss[0]['問題'] = '末尾に句点がない';
  assert.ok(run('覆うべきもの', put('m.json', { 覆うべきもの: part['覆うべきもの'], 足りない箇所: miss })).stderr.includes('末尾が「。」でない'));
});
test('見出しの分け方は、目次の見出しと 1 行ずつ対応し、決まらないを外れにする', () => {
  const toc = path.join(tmp, '目次.txt');
  fs.writeFileSync(toc, '# a.md\t5\n1-2\t1\t題\t\n3-5\t2\t本文\t流れの語あり\n');
  const rows = [
    { ファイル: 'a.md', 見出し: '題', 行の範囲: '1-2', 分け方: '参照', 決め手になった文: '題だけ' },
    { ファイル: 'a.md', 見出し: '本文', 行の範囲: '3-5', 分け方: '範囲', 決め手になった文: '流れを書く' },
  ];
  assert.equal(run('見出しの分け方', put('h.json', { 確かめる範囲: '流れを通す', 見出しの分け方: rows }), toc).status, 0);
  assert.ok(run('見出しの分け方', put('h2.json', { 確かめる範囲: '流れを通す', 見出しの分け方: rows.slice(0, 1) }), toc).stderr.includes('目次の見出しに 1 行がない'));
  rows[1]['分け方'] = '決まらない';
  assert.ok(run('見出しの分け方', put('h3.json', { 確かめる範囲: '流れを通す', 見出しの分け方: rows }), toc).stderr.includes('決まらない'));
});
test('引数の誤りは終了コード 2 を返す', () => {
  assert.equal(run('候補').status, 2);
  assert.equal(run('その他', 'x.json').status, 2);
});
