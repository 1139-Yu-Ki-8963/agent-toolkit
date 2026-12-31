#!/usr/bin/env node
// 目的: build-design-md.mjs が、雛形の一覧の行の項目を確かめ、決定の記録の項目「雛形」の場所と version に当たる行を引くことを、架空の雛形の行で確かめる。あわせて、../共通/assets/雛形の一覧.json が generating-design-decision-record の ../共通/assets/雛形の一覧.json と 1 字も違わない写しであることを確かめる。相手のスキルのフォルダ(同じ親のフォルダの下)がないときは、写しの比べを飛ばす
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-design-md.mjs、このスキルと、同じ親のフォルダの下にある generating-design-decision-record の ../共通/assets/雛形の一覧.json、実物の一覧の行が指す references/ のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTemplates, templateExcludedPath, templateFor, templatePath } from '../build-design-md.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import スキル from '../../../共通/scripts/スキル.js';

const SKILL = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const REL = path.join('assets', '雛形の一覧.json');
const theirs = スキル.part(path.join(path.dirname(SKILL), 'generating-design-decision-record', REL));
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'template-list-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const ROW = { 題名: '見本のデザインシステム', 'ZIP の名前の形': 'sample-ds-\\d{8}\\.zip', 'ZIP の名前': 'sample-ds-20260101.zip', 'ZIP の場所': 'https://example.com/ds/sample-ds-20260101.zip', sha256: 'a'.repeat(64), 'トップの URL の形': '^https://example.com/ds/?$', 'リソースの URL': 'https://example.com/ds/resources/', 雛形のファイル: '見本の雛形.md', 入れなかった決まりのファイル: '見本に入れなかった決まり.md', 雛形から入れないトークン: [], 'Overview から外す行の形': '^見本は', '既にある Overview に足す行の形': '^出典' };
const OTHER = { ...ROW, 題名: '別の見本', 'ZIP の場所': 'https://example.org/kit/other-kit-v002.zip', sha256: 'b'.repeat(64) };
let n = 0;
const write = (rows) => { const f = path.join(D, `${++n}.json`); fs.writeFileSync(f, JSON.stringify({ 雛形: rows })); return f; };

test('架空の行の一覧から、決定の記録の雛形の場所と version に当たる行を引き、当たらないときは null', { skip: AJV_SKIP }, () => {
  const rows = readTemplates(write([ROW, OTHER]));
  assert.equal(templateFor({ location: OTHER['ZIP の場所'], version: 'b'.repeat(64) }, rows).題名, '別の見本');
  assert.equal(templateFor({ location: ROW['ZIP の場所'], version: 'b'.repeat(64) }, rows), null);
  assert.equal(templateFor(null, rows), null);
  assert.equal(path.basename(templatePath(ROW)), '見本の雛形.md');
  assert.equal(path.basename(templateExcludedPath(ROW)), '見本に入れなかった決まり.md');
});

test('項目を欠く行は、読めない', { skip: AJV_SKIP }, () => {
  assert.throws(() => readTemplates(write([{ ...ROW, 雛形のファイル: '' }])), /雛形のファイル/);
});

test('実物の雛形の一覧の行が指す雛形のファイルと入れなかった決まりのファイルは、references/ にある', { skip: AJV_SKIP }, () => {
  for (const r of readTemplates()) {
    assert.ok(fs.existsSync(templatePath(r)), r.雛形のファイル);
    assert.ok(fs.existsSync(templateExcludedPath(r)), r.入れなかった決まりのファイル);
  }
});

test('../共通/assets/雛形の一覧.json は、generating-design-decision-record の写しと同じ', { skip: !fs.existsSync(theirs) && 'generating-design-decision-record のフォルダがない' }, () => {
  assert.ok(fs.readFileSync(スキル.part(path.join(SKILL, REL))).equals(fs.readFileSync(theirs)));
});
