#!/usr/bin/env node
// 目的: build-choices.mjs が、決まりの取り出しの結果の文と勧める区分を持つ決定の候補と、script の構文が通り外を読まない選ぶ画面を書くことと、primary を CSS 変数の名前からだけ勧めること(choices.mjs の組み立て)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-choices.mjs、choices.mjs、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeFixture } from '../make-sample.mjs';
import { build } from '../build-choices.mjs';
import { buildCandidates } from '../choices.mjs';

const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'build-choices-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

test('決定の候補と選ぶ画面を書く', () => {
  const project = writeFixture(path.join(D, 'p'));
  const result = path.join(D, 'result');
  const tmp = path.join(D, 'tmp');
  fs.mkdirSync(result);
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, 'rule-1.json'), JSON.stringify({ candidates: [{ 番号: 1, file: 'a.md', line: 3, text: '<b>必ず</b>使う。', weight: '直す' }, { 番号: 2, file: 'a.md', line: 4, text: '背景です。' }] }));
  fs.writeFileSync(path.join(tmp, 'rules-1.json'), JSON.stringify({ 規則: [{ 番号: [1] }], 入れなかった決まり: [], 決まりでない: [{ 番号: 2 }] }));
  assert.deepEqual(build(project, tmp, result), { 値: 3, 部品のまとまり: 1, 文: 2, 保留: 1 });
  const c = JSON.parse(fs.readFileSync(path.join(result, '決定の候補.json'), 'utf8'));
  assert.deepEqual(c.sentences.map((x) => [x.key, x.kind, x.strong]), [['1:1', '規則', true], ['1:2', '決まりでない', false]]);
  assert.deepEqual(c.values.filter((v) => v.adopt).map((v) => [v.value, v.name]), [['#1A5FB4', 'primary']]);
  assert.deepEqual(c.parts[0].kinds, { C001: '基本', C002: '変種', C003: '画面専用', C004: '使わない' });
  const html = fs.readFileSync(path.join(result, '決定の選択.html'), 'utf8');
  const script = path.join(D, 'client.js');
  fs.writeFileSync(script, html.match(/<script>([\s\S]*)<\/script>/)[1]);
  assert.equal(spawnSync(process.execPath, ['--check', script]).status, 0);
  assert.doesNotMatch(html, /<link |<script src|<img |url\(|<b>必ず/);
});

test('定義のないクラスだけのまとまりは使える作りとして勧め、同じトークン名は 1 つの値にだけ勧める', () => {
  const inventory = {
    値: { 色: [{ 値: '#ffffff' }, { 値: '#000000' }] },
    CSS変数: [{ 名前: '--primary', 値: '#ffffff' }, { 名前: '--primary', 値: '#000000' }],
    部品: [{ id: 'C001', タグ: 'button', クラス: ['px-4'], 回数: 2, 出現: [] }],
    部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 2, 変種: ['C001'] }],
    クラス: { 'px-4': { 定義がある: false } },
  };
  const c = buildCandidates({ inventory, designText: '', recordText: '' });
  assert.deepEqual(c.values.map((v) => [v.name, v.adopt]), [['primary', true], ['', false]]);
  assert.deepEqual(c.parts[0].kinds, { C001: '基本' });
});

test('CSS 変数の名前は、分類の頭の語を外して勧め、ほかの分類の変数は使わない', () => {
  const inventory = {
    値: { 色: [{ 値: '#000000' }], 文字の大きさ: [{ 値: '16px' }], 余白: [{ 値: '16px' }] },
    CSS変数: [{ 名前: '--color-primary', 値: '#000000' }, { 名前: '--space-md', 値: '16px' }],
  };
  const c = buildCandidates({ inventory, designText: '', recordText: '' });
  assert.deepEqual(c.values.map((v) => [v.group, v.name]), [['色', 'primary'], ['文字の大きさ', ''], ['余白', 'md']]);
});
