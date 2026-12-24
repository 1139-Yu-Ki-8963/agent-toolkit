#!/usr/bin/env node
// 目的: classify-sentences.mjs が、振り分けの表の行ごとに当たる文と当たらない文を表のとおりの案にし、同じ文書を 2 回流すとバイトで同じ結果を書くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の classify-sentences.mjs、read-rule-document.js、assets/文の振り分けの表.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from './ajv-skip.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bare, classify, readTables } from '../classify-sentences.mjs';
import ruleDocument from '../read-rule-document.js';
import { norm } from '../check-extracted-rules.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'classify-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
// 道具(.tools/)がない所でも振り分けを確かめられるように、表は、形を確かめずに JSON から読む。
const tables = readTables(JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', '文の振り分けの表.json'), 'utf8')));
const of = (text, o = {}, seen = new Map()) => classify(tables, { text, weight: ruleDocument.strengthOf(text)?.weight ?? '', 見出し: [], 表: false, ...o }, seen);
const 案 = (text, o) => of(text, o).案;

test('行 1: 前の文と同じ 6 文字以上の文は重複にし、5 文字の文と違う文は重複にしない', () => {
  const seen = new Map([[bare('ボタンは青にする。'), { doc: 1, 番号: 1 }], [bare('青にする。'), { doc: 1, 番号: 2 }]]);
  assert.deepEqual(of('- ボタンは、青にする', {}, seen).重複元, { doc: 1, 番号: 1 });
  assert.equal(of('青にする', {}, seen).重複元, null);
  assert.equal(of('ボタンは赤にする。', {}, seen).重複元, null);
});

test('数の意味を変える小数点と不等号が違う文は重複にせず、タグだけの行は候補にも強さの語の行にもせず、コメントと画像を持つ文の引用は本文にある', () => {
  for (const [a, b] of [['比は 4.5:1 以上にする。', '比は 45:1 以上にする。'], ['行間は 1.5em にする。', '行間は 15em にする。'], ['字間は -1px にする。', '字間は 1px にする。'], ['幅は > 320px にする。', '幅は < 320px にする。']]) assert.notEqual(bare(a), bare(b), a);
  const html = path.join(D, 'b.html');
  fs.writeFileSync(html, '<span title="禁止"></span>\n<p>本文の色は<!-- x -->青にすること。</p>\n<p>見本は<img src="a.png" alt="青の見本">にすること。</p>\n');
  const doc = ruleDocument.read([html], 'b');
  assert.deepEqual(doc.candidates.map((c) => c.text), ['本文の色は青にすること。', '見本は青の見本にすること。']);
  assert.deepEqual(doc.sentences, []);
  for (const c of doc.candidates) assert.ok(norm(doc.texts[0].text).includes(norm(c.text)), c.text);
});

test('行 2:強さの語がなく「か」で終わる文と表の行は点検の問いにする', () => {
  assert.equal(案('ボタンは押せるか。'), '決まりでない: 点検の問い');
  assert.equal(案('| 1 | ボタンは押せるか |', { 表: true }), '決まりでない: 点検の問い');
  assert.notEqual(案('必ず確かめるべきか。'), '決まりでない: 点検の問い');
  assert.notEqual(案('| ボタンは押せるか | はい |', { 表: true }), '決まりでない: 点検の問い');
});

test('行 3: 画面の外の語を持つ文は、入れなかった決まりにする', () => {
  assert.equal(案('権限は画面仕様に書くこと。'), '入れなかった決まり: DESIGN.md の規則を置く 8 個の節のどれにも当たらない');
  assert.notEqual(案('権限のない操作のボタンは隠すこと。'), '入れなかった決まり: DESIGN.md の規則を置く 8 個の節のどれにも当たらない');
});

test('行 4: 強さの語がなく言い切りでない文と「である」「ます」で終わる文は背景にし、強さの語か表の行は背景にしない', () => {
  for (const t of ['ボタンは操作の入口です。', 'ボタンの色の一覧', 'ボタンを青にします。', 'ボタンは入口である。', 'ボタンは青にしている。']) assert.equal(案(t), '決まりでない: 背景・由来', t);
  for (const t of ['ボタンは青にする。', 'ボタンは増やさない。', 'ボタンは 1 つにすること(例: 送信)。', '必ずボタンを青にします。']) assert.equal(案(t), '規則: Components', t);
  assert.equal(案('| ボタン | 青 |', { 表: true }), '規則: Components');
});

test('行 5: 文の語、近い見出しの語の順に、節の語の表を上の行から見る', () => {
  assert.equal(案('フォーカスの色を変える。'), '規則: Accessibility');
  assert.equal(案('エラーのメッセージの色を変える。'), '規則: Components');
  assert.equal(案('16進の色を直に書かない。'), '規則: Colors');
  assert.equal(案('WCAG の基準を満たす。'), '規則: Accessibility');
  assert.equal(案('1 つにすること。', { 見出し: ['数', '余白'] }), '規則: Layout');
  assert.equal(案('角丸にすること。', { 見出し: ['余白'] }), '規則: Shapes');
});

test('行 6: どれにも当たらない文は保留にする', () => {
  assert.equal(案('1 つにすること。'), '保留');
});

test('候補は、題名を除く見出しと表の行を持ち、同じ文書を 2 回流すと振り分けがバイトで同じになる', { skip: AJV_SKIP }, () => {
  const md = path.join(D, 'a.md');
  fs.writeFileSync(md, '# 色の題名\n\n## 余白\n\n1 つにすること。\n\n| 項目 | 問い |\n| --- | --- |\n| 1 | 押せるか。次もよいか |\n');
  const doc = ruleDocument.read([md], 'a');
  assert.deepEqual(doc.candidates.map((c) => [c.text, c.見出し, c.表]), [['1 つにすること。', ['余白'], false], ['| 1 | 押せるか。次もよいか |', ['余白'], true]]);
  const run = (dir) => {
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'rule-1.json'), JSON.stringify(doc));
    assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'classify-sentences.mjs'), dir, '1']).status, 0);
    return fs.readFileSync(path.join(dir, '振り分け-1.json'));
  };
  assert.ok(run(path.join(D, 'x')).equals(run(path.join(D, 'y'))));
});

test('HTML のページも、上の見出しと表の行を持つ', () => {
  const html = path.join(D, 'a.html');
  fs.writeFileSync(html, '<h1>題名</h1>\n<h2>余白</h2>\n<p>1 つにすること。</p>\n<table><tr><td>あ</td><td>押せるか</td></tr></table>\n');
  const c = ruleDocument.read([html], 'a').candidates;
  assert.deepEqual(c.map((x) => [x.text.replace(/\s+/g, ' '), x.見出し, x.表]), [['1 つにすること。', ['余白'], false], ['あ 押せるか', ['余白'], true]]);
});

test('行 0: 見出しの行は、強さの語を持っていても決まりでない(目次・案内)にし、下の同じ文の重複元にしない', { skip: AJV_SKIP }, () => {
  assert.equal(案('必須の項目の色', { 見出し行: true }), '決まりでない: 目次・案内');
  const md = path.join(D, 'h.md');
  fs.writeFileSync(md, '## ボタンの禁止事項\n\n- ボタンの禁止事項\n');
  const html = path.join(D, 'h.html');
  fs.writeFileSync(html, '<h2>ボタンの禁止事項</h2>\n<p>色を青にすること。</p>\n');
  for (const [file, want] of [[md, ['決まりでない: 目次・案内', '規則: Components']], [html, ['決まりでない: 目次・案内', '規則: Colors']]]) {
    const dir = path.join(D, `h-${path.extname(file).slice(1)}`);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'rule-1.json'), JSON.stringify(ruleDocument.read([file], 'h')));
    assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'classify-sentences.mjs'), dir, '1']).status, 0);
    const out = JSON.parse(fs.readFileSync(path.join(dir, '振り分け-1.json'), 'utf8')).文;
    assert.deepEqual(out.map((s) => s.案), want);
    assert.deepEqual(out.map((s) => s.重複元), [null, null]);
  }
});
