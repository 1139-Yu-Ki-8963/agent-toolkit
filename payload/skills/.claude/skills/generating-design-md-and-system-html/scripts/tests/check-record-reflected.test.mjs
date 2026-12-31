#!/usr/bin/env node
// 目的: build-design-md.mjs が、DESIGN.md の下書きが決定の記録のすべての決定(値、トークン、規則の塊、消す規則、出典の行、name と description)を持つかを確かめ、足りない点を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-design-md.mjs、sample/決定の記録.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, sha256, unreflected } from '../build-design-md.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = fs.readFileSync(path.join(HERE, 'sample', '決定の記録.json'), 'utf8');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-reflected-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const built = build({ recordText: SAMPLE, existingText: null, templateText: null });

test('組み立てた下書きは、足りない点が 0 件', () => {
  assert.deepEqual(unreflected(built.text, SAMPLE, built.report, sha256(SAMPLE)), []);
});

test('値の決定が違うとき、規則の塊が消えたとき、出典の行が消えたときは、足りない点として出す', () => {
  // 値、規則の番号、出典の行の 3 つを、1 つずつ外す。
  const wrong = built.text.replace('primary: "#1A5FB4"', 'primary: "#000000"').replace('### Colors-01', '### Colors-09').replace(/- S2: .*\n/, '');
  const list = unreflected(wrong, SAMPLE, built.report, sha256(SAMPLE));
  assert.ok(list.some((x) => /D1: front matter の colors.primary/.test(x)), list.join('\n'));
  assert.ok(list.some((x) => /規則 Colors-01 の塊が下書きにない/.test(x)));
  assert.ok(list.some((x) => /出典 S2 の行が/.test(x)));
});

test('足りない点がないとき 0 件、あるときはその点を返す', () => {
  const sha = sha256(SAMPLE);
  assert.deepEqual(unreflected(built.text, SAMPLE, built.report, sha), []);
  const bad = unreflected(built.text.replace('name: sample-project', 'x: 1'), SAMPLE, built.report, sha);
  assert.ok(bad.some((x) => /name がない/.test(x)), bad.join('\n'));
});

test('決まりの対象がある規則は、DESIGN.md の下書きに「- 決まりの対象:」の行を出典の次に持ち、空の規則は持たない', () => {
  const lines = built.text.split('\n');
  const at = lines.findIndex((l) => l.startsWith('### Colors-01: '));
  assert.match(lines[at + 1], /^- 出典: /);
  assert.equal(lines[at + 2], '- 決まりの対象: どの画面でも、本文の文字の色');
  const empty = lines.findIndex((l) => l.startsWith('### Components-01: '));
  // 空の規則の塊の、次の見出しまでを取る。
  const block = lines.slice(empty + 1, lines.findIndex((l, i) => i > empty && /^#{2,3} /.test(l)));
  assert.ok(block.length > 0 && block.every((l) => !l.startsWith('- 決まりの対象:')), block.join('\n'));
});

test('決まりの対象がある規則の行が消えたときと、空の規則に行があるときは、足りない点として出す', () => {
  // 決まりの対象の行だけを消す。
  const noLine = built.text.replace(/- 決まりの対象: どの画面でも、本文の文字の色\n/, '');
  assert.ok(unreflected(noLine, SAMPLE, built.report, sha256(SAMPLE)).some((x) => /規則 Colors-01 の行「- 決まりの対象:/.test(x)));
  // 決まりの対象を持たない規則に、行を足す。
  const extra = built.text.replace(/(### Components-01: .*\n- 出典: .*\n)/, '$1- 決まりの対象: 余計な行\n');
  assert.ok(unreflected(extra, SAMPLE, built.report, sha256(SAMPLE)).some((x) => /規則 Components-01 の決まりの対象が空なのに/.test(x)));
});
