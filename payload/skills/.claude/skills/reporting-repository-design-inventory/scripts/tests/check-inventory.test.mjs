#!/usr/bin/env node
// 目的: check-inventory.mjs が、正しい画面の見た目の現状調査結果.json を通し、回数、引用、sha256 の違いを見つけることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-inventory.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { problems } from '../check-inventory.mjs';
import { collect } from '../collect-inventory.mjs';
import { writeFixture, writeMechanismFixture } from '../make-sample.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const p = writeFixture(path.join(tmp, 'p'));
const inv = () => collect(p, '2026-01-15T09:00');

test('集めたままの画面の見た目の現状調査結果.json は合う', () => assert.deepEqual(problems(p, inv()), []));

test('回数と引用の違いを見つける', () => {
  const a = inv();
  a.部品[0].回数 += 1;
  a.値.色[0].出現[0].引用 = 'ない文';
  assert.equal(problems(p, a).length, 2);
});

test('集めたあとにファイルを変えると、sha256 の違いを見つける', () => {
  const a = inv();
  fs.appendFileSync(path.join(p, 'src/order.html'), '\n');
  assert.ok(problems(p, a).some((m) => m.includes('sha256')));
});

test('部品の仕組みのタグを教えて集めた画面の見た目の現状調査結果.json も合い、拾うタグにないタグの印は見つける', () => {
  const d = writeMechanismFixture(writeFixture(path.join(tmp, 'mech')));
  const r = collect(d, '2026-01-15T09:00', { タグ: ['ui_button'], 文書: '' });
  assert.deepEqual(problems(d, r), []);
  r.部品の仕組みのタグ.拾うタグ = [];
  assert.ok(problems(d, r).some((x) => x.includes('拾うタグにない')));
});
