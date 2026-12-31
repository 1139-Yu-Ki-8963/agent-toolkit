#!/usr/bin/env node
// 目的: definition.mjs の直しの当て方と確かめを、架空の決めごとで確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプトと assets のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyFixes, createDefinition, validate } from '../definition.mjs';
import { F } from '../definition.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(p, 'utf8');
const voc = JSON.parse(read(path.join(SKILL, 'assets', '言葉の一覧.json')));

test('条件 5: 決めを替える(架空の決めごとの一覧で確かめる)', () => {
  const fake = structuredClone(voc);
  fake['決めごと']['結合'] = [{ '名前': '架空の決め', '既定': 'あ', '選べる値': ['あ', 'い'] }];
  const base = createDefinition(fake);
  const fix = (value) => [{ '直し': '決めを替える', '工程': '結合', '決めごと': '架空の決め', '決め': value, '根拠': '理由' }];
  assert.equal(applyFixes(base, fix('う'), fake).errors.length, 1);
  const ok = applyFixes(base, fix('い'), fake);
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.def[F.rules]['結合'], [{ '決めごと': '架空の決め', '値': 'い', '根拠': '理由' }]);
  assert.deepEqual(validate(ok.def, fake, '.').errors, []);
  for (const back of ['あ', '']) assert.deepEqual(applyFixes(ok.def, fix(back), fake).def[F.rules]['結合'], []);
});
