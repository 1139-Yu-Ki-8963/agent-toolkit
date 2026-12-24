#!/usr/bin/env node
// 目的: template-list.mjs が、雛形の一覧の行の項目を確かめ、ZIP の名前の形とトップの URL の形を正規表現にすることを、架空の雛形の行で確かめる。あわせて、assets/雛形の一覧.json が generating-design-md-and-system-html の assets/雛形の一覧.json と 1 字も違わない写しであることを確かめる。相手のスキルのフォルダ(同じ親のフォルダの下)がないときは、写しの比べを飛ばす
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の template-list.mjs、このスキルと、同じ親のフォルダの下にある generating-design-md-and-system-html の assets/雛形の一覧.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { folderRe, readTemplates, topRe, zipRe } from '../template-list.mjs';

const SKILL = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const REL = path.join('assets', '雛形の一覧.json');
const theirs = path.join(path.dirname(SKILL), 'generating-design-md-and-system-html', REL);
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'template-list-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const ROW = { 題名: '見本のデザインシステム', 'ZIP の名前の形': 'sample-ds-\\d{8}\\.zip', 'ZIP の名前': 'sample-ds-20260101.zip', 'ZIP の場所': 'https://example.com/ds/sample-ds-20260101.zip', sha256: 'a'.repeat(64), 'トップの URL の形': '^https://example.com/ds/?$', 'リソースの URL': 'https://example.com/ds/resources/', 雛形のファイル: '見本の雛形.md', 入れなかった決まりのファイル: '見本に入れなかった決まり.md', 雛形から入れないトークン: [], 'Overview から外す行の形': '^見本は', '既にある Overview に足す行の形': '^出典' };
let n = 0;
const write = (rows) => { const f = path.join(D, `${++n}.json`); fs.writeFileSync(f, JSON.stringify({ 雛形: rows })); return f; };

test('架空の行の一覧を読み、ZIP の名前、展開したフォルダ、トップの URL の形を正規表現にする', { skip: AJV_SKIP }, () => {
  const [r] = readTemplates(write([ROW]));
  assert.ok(zipRe(r, true).test('sample-ds-20991231.zip'));
  assert.ok(!zipRe(r, true).test('x-sample-ds-20991231.zip'));
  assert.ok(folderRe(r).test('sample-ds-20260101'));
  assert.ok(!folderRe(r).test('sample-ds-20260101.zip'));
  assert.ok(topRe(r).test('https://example.com/ds'));
  assert.equal(readTemplates(write([])).length, 0);
});

test('項目を欠く行、\\.zip で終わらない形、形に合わない ZIP の名前は、読めない', { skip: AJV_SKIP }, () => {
  assert.throws(() => readTemplates(write([{ ...ROW, sha256: '' }])), /sha256/);
  assert.throws(() => readTemplates(write([{ ...ROW, 'ZIP の名前の形': 'sample-ds-\\d{8}' }])), /ZIP の名前の形: 値が正規表現/);
  assert.throws(() => readTemplates(write([{ ...ROW, 'ZIP の名前': 'other.zip' }])), /形に合わない/);
});

test('assets/雛形の一覧.json は、generating-design-md-and-system-html の写しと同じ', { skip: !fs.existsSync(theirs) && 'generating-design-md-and-system-html のフォルダがない' }, () => {
  assert.ok(fs.readFileSync(path.join(SKILL, REL)).equals(fs.readFileSync(theirs)));
});
