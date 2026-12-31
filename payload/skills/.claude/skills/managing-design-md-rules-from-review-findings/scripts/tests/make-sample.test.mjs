#!/usr/bin/env node
// 目的: make-sample.mjs が、同じ指摘を繰り返し持つ見本から、書き戻す、機械へ移す、剪定するの 3 段階を通して流し、決定の記録と書き戻しの記録が期待する形になり、流すたびに同じ中身になるかを確かめる
// 引数: なし
// 読むもの: なし(このスキルのスクリプトを、見本のフォルダの中で流す)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { build } from '../make-sample.mjs';
import { readJson } from '../common.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-test-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const tree = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tree(path.join(dir, e.name), base) : [[path.relative(base, path.join(dir, e.name)), fs.readFileSync(path.join(dir, e.name), 'utf8')]]));

test('3 段階を通すと、規則の追加と強化、機械へ移す、剪定の 4 種類の案が出る', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, 'a');
  build(out);
  const rec = path.join(out, 'project', 'ui-review-writeback');
  const kinds = [1, 2, 3].map((n) => readJson(path.join(rec, `結果-${n}`, '書き戻しの案.json')).案.map((p) => p.種類));
  assert.deepEqual(kinds, [['規則の追加', '規則の強化'], ['機械へ移す'], ['剪定']]);
  const record = readJson(path.join(out, 'project', 'DESIGN.mdの決定の記録.json'));
  assert.deepEqual(record.規則.map((r) => r.見出し), ['Accessibility-01']);
  assert.deepEqual(record.消す規則, ['Colors-01']);
  assert.deepEqual(readJson(path.join(rec, '書き戻しの記録.json')).記録.map((r) => r.種類), ['書き戻した', '書き戻した', '移した', '剪定した']);
  assert.match(fs.readFileSync(path.join(rec, '結果-1', '書き戻しの案.html'), 'utf8'), /<h2>P001 規則の追加 Accessibility-01<\/h2>/);
});

test('見本は、フォルダの場所が違っても、同じ中身になる', { skip: AJV_SKIP }, () => {
  build(path.join(tmp, 'x'));
  build(path.join(tmp, 'y'));
  assert.deepEqual(tree(path.join(tmp, 'x')), tree(path.join(tmp, 'y')));
});

test('見本の段階を途中で止めると、そこまでの記録だけが残る', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, 'z');
  build(out, 2);
  const rec = path.join(out, 'project', 'ui-review-writeback');
  assert.equal(fs.existsSync(path.join(rec, '結果-3')), false);
  assert.equal(readJson(path.join(rec, '書き戻しの記録.json')).記録.length, 3);
});

test('空でない見本のフォルダは、消さずに止まる', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, 'nonempty');
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'keep.txt'), 'x');
  assert.throws(() => build(out), (e) => e.code === 2);
  assert.equal(fs.readFileSync(path.join(out, 'keep.txt'), 'utf8'), 'x');
});
