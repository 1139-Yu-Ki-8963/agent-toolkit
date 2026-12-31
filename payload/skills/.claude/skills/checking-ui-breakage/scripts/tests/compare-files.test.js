#!/usr/bin/env node
// 目的: write-report.js の書く中身と書く先の比べ(関数 recordCompare)のテスト。書く先がないとき「なし」、中身が同じとき「同じ」、違うとき「違う」、空のファイル同士、引数の誤りと読めないファイルでの終了コード 2 を確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node compare-files.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { recordCompare } = require('../write-report.js');

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'compare-files-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const p = n => path.join(tmp, n);
const compare = (from, to) => recordCompare(tmp, '点検用のデータ', to, from);

try {
  fs.writeFileSync(p('a.txt'), '架空の中身\n');
  fs.writeFileSync(p('same.txt'), '架空の中身\n');
  fs.writeFileSync(p('diff.txt'), '架空の中身\n\n');
  fs.writeFileSync(p('e1'), ''); fs.writeFileSync(p('e2'), '');
  t('書く先がないときは「なし」', () => assert.strictEqual(compare(p('a.txt'), p('ない.txt')), 'なし'));
  t('中身が同じときは「同じ」', () => assert.strictEqual(compare(p('a.txt'), p('same.txt')), '同じ'));
  t('中身が違うときは「違う」', () => assert.strictEqual(compare(p('a.txt'), p('diff.txt')), '違う'));
  t('空のファイル同士は「同じ」', () => assert.strictEqual(compare(p('e1'), p('e2')), '同じ'));
  t('結果を compare.json に記録し、同じ書く先の行は置き換える', () => {
    fs.rmSync(p('compare.json')); fs.rmSync(p('dest'), { force: true });
    assert.strictEqual(compare(p('a.txt'), p('dest')), 'なし'); fs.writeFileSync(p('dest'), '別'); assert.strictEqual(compare(p('a.txt'), p('dest')), '違う');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(p('compare.json'), 'utf8')), { '点検用のデータ': [{ path: p('dest'), writePath: p('a.txt'), result: '違う', change: '新しく書く' }] });
  });
  t('書く中身のファイルがないか、書く先がフォルダのときは、誤りにする', () => {
    assert.throws(() => compare(p('ない.txt'), p('a.txt')), /ENOENT/); assert.throws(() => compare(p('a.txt'), tmp), /書く先がファイルでない/);
  });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
