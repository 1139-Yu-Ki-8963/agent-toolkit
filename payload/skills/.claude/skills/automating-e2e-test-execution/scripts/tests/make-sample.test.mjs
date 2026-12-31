#!/usr/bin/env node
// 目的: make-sample.mjs が、見本の結果入りのテストケースの JSON から、見本のフォルダにテスト仕様書の HTML を書き、見本の JSON が検査に通り、引数の誤りを 2 で断るかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-sample.mjs と、./見本の JSON/テストケース-結果-1.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { validate } = require('./テストケースの確かめ.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-sample.mjs');
const sample = path.join(here, '見本の JSON', 'テストケース-結果-1.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('見本の結果入りの JSON は、スキーマの検査に通り、結果が合格、不合格、保留の行を持ち、実施した環境が空でない', () => {
  const obj = JSON.parse(fs.readFileSync(sample, 'utf8'));
  assert.deepEqual(validate(obj), []);
  // 結果の値を重ねずに並べ、不合格、合格、保留の 3 つがそろうことを順番に関係なく確かめる
  assert.deepEqual([...new Set(obj.テストケース.map((c) => c.結果.結果))].sort(), ['不合格', '合格', '保留'].sort());
  for (const c of obj.テストケース) assert.notEqual(c.結果.実施した環境, '', c.ID);
});

test('見本のフォルダに、テスト仕様書の HTML を書く', () => {
  const dir = path.join(tmp, '見本');
  const r = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const html = fs.readFileSync(path.join(dir, 'テスト仕様書-結合-1.html'), 'utf8');
  // 出力が HTML の文書であることを確かめる
  assert.match(html, /<html/);
  // 見本の行の ID TC-002 が HTML に出ることを確かめる
  assert.match(html, /TC-002/);
});

test('同じ見本のフォルダで 2 回目を実行すると、書き直さずに 0 で「変更なし:」を出し、違う中身の見本があるときは 1 で残す', () => {
  const dir = path.join(tmp, '2 回');
  const go = () => spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
  const out = path.join(dir, 'テスト仕様書-結合-1.html');
  assert.equal(go().stdout, `書いた: ${out}\n`);
  const again = go();
  assert.equal(again.status, 0, again.stderr);
  assert.equal(again.stdout, `変更なし: ${out}\n`);
  fs.writeFileSync(out, '別の中身');
  assert.equal(go().status, 1);
  assert.equal(fs.readFileSync(out, 'utf8'), '別の中身');
});

test('引数がないときと余分な引数があるときは 2', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'a'), 'b'], { encoding: 'utf8' }).status, 2);
});

test('render-html.js が失敗したときは、標準エラーの全部の行を出して 1', () => {
  const dir = path.join(tmp, '失敗', 's', 'scripts');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(script, path.join(dir, 'make-sample.mjs'));
  fs.mkdirSync(path.join(dir, 'shared'));
  fs.writeFileSync(path.join(dir, '../../共通/scripts/shared/HTMLを作る.mjs'), "console.error('理由: 形が違う'); console.error('理由: eta を入れていない'); process.exit(1);\n");
  const r = spawnSync(process.execPath, [path.join(dir, 'make-sample.mjs'), path.join(dir, 'out')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  // 描くスクリプトの 1 行目の理由が、そのまま出ることを確かめる
  assert.match(r.stderr, /形が違う/);
  // 2 行目の理由も出ることを確かめる
  assert.match(r.stderr, /eta を入れていない/);
});
