#!/usr/bin/env node
// 目的: build-report.mjs が、外を読む要素のない HTML を書き、リポジトリの中の文を要素にしないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-report.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildHtml } from '../build-report.mjs';
import { collect } from '../collect-inventory.mjs';
import { writeFixture, writeMechanismFixture } from '../make-sample.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('集めた値を載せ、script と link と src を持たない', () => {
  const html = buildHtml(collect(writeFixture(path.join(tmp, 'p')), '2026-01-15T09:00'));
  assert.ok(html.includes('#1a5fb4'));
  assert.ok(html.includes('ext-only'));
  assert.doesNotMatch(html, /<(script|link|img|iframe)\b/i);
  assert.doesNotMatch(html, /url\(/i);
});

test('部品の仕組みのタグの章と、種類の属性と出どころを部品の表に載せる', () => {
  const d = writeMechanismFixture(writeFixture(path.join(tmp, 'mech')));
  const html = buildHtml(collect(d, '2026-01-15T09:00'));
  assert.ok(html.includes('<h2>部品の仕組みのタグ(2 種類)</h2>'));
  assert.ok(html.includes('<td>primary</td>'));
  assert.ok(html.includes('スクリプトが集めた'));
  assert.ok(html.includes('<td>V001</td>'));
});
