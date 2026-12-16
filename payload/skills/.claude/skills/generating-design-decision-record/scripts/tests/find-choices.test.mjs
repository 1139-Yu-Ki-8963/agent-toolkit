#!/usr/bin/env node
// 目的: find-choices.mjs が、選択のファイルの有無、版と確かめの印、強さの語を持つ文と基本の作りの決まり、振り分けを変えた文、--sentences の突き合わせを確かめることと、選ぶ画面の確かめの印の計算が同じ値になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-choices.mjs、build-choices.mjs、choices.mjs、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { writeFixture, proposedSelection } from '../make-sample.mjs';
import { build } from '../build-choices.mjs';
import { canonical, fnv } from '../choices.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'find-choices.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-choices-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('選択の確かめと、振り分けを変えた文', () => {
  const project = writeFixture(path.join(D, 'p'));
  const result = path.join(D, 'result');
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(result);
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, 'rule-1.json'), JSON.stringify({ candidates: [{ 番号: 1, text: '必ず使う。', weight: '直す' }, { 番号: 2, text: '背景です。' }] }));
  fs.writeFileSync(path.join(tmp, 'rules-1.json'), JSON.stringify({ 規則: [{ 番号: [1] }], 入れなかった決まり: [], 決まりでない: [{ 番号: 2 }] }));
  build(project, tmp, result);
  const save = (sel) => { sel['確かめの印'] = fnv(canonical(sel)); fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(sel)); };
  assert.equal(run(result, tmp).status, 3);

  const sel = proposedSelection(tmp);
  // 画面に埋めた関数の文が、同じ印を出す。
  const html = fs.readFileSync(path.join(result, '決定の選択.html'), 'utf8');
  const functions = html.match(/<script>([\s\S]*?)\nfunction collect/)[1];
  assert.equal(vm.runInNewContext(`${functions}\nfnv(canonical(${JSON.stringify(sel)}))`), sel['確かめの印']);

  sel['文']['1:2'] = '入れなかった決まり';
  save(sel);
  let r = run(result, tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout)['変わった文'].map((x) => [x.key, x.from, x.to]), [['1:2', '決まりでない', '入れなかった決まり']]);
  assert.equal(run(result, tmp, '--sentences').status, 1);
  fs.writeFileSync(path.join(tmp, 'rules-1.json'), JSON.stringify({ 規則: [{ 番号: [1] }], 入れなかった決まり: [{ 番号: [2] }], 決まりでない: [] }));
  assert.equal(run(result, tmp, '--sentences').status, 0);

  fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify({ ...sel, 値: {} }));
  r = run(result, tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /確かめの印/);
  sel['文']['1:1'] = '決まりでない';
  save(sel);
  assert.match(run(result, tmp).stderr, /強さの語/);
  sel['文']['1:1'] = '規則';
  sel['部品'].G001.C001 = '変種';
  save(sel);
  assert.match(run(result, tmp).stderr, /基本の作りがない/);
});
