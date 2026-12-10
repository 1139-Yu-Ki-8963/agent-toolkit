#!/usr/bin/env node
// 目的: compare-files.js のテスト。書く先がないとき「なし」、中身が同じとき「同じ」、違うとき「違う」、空のファイル同士、引数の誤りと読めないファイルでの終了コード 2 を確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node compare-files.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { compare } = require('../compare-files.js');

const SCRIPT = path.join(__dirname, '..', 'compare-files.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'compare-files-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }
const p = n => path.join(tmp, n);
const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' });

try {
  fs.writeFileSync(p('a.txt'), '架空の中身\n');
  fs.writeFileSync(p('same.txt'), '架空の中身\n');
  fs.writeFileSync(p('diff.txt'), '架空の中身\n\n');
  fs.writeFileSync(p('e1'), ''); fs.writeFileSync(p('e2'), '');
  t('書く先がないときは「なし」', () => assert.strictEqual(compare(p('a.txt'), p('ない.txt')), 'なし'));
  t('中身が同じときは「同じ」', () => assert.strictEqual(compare(p('a.txt'), p('same.txt')), '同じ'));
  t('中身が違うときは「違う」', () => assert.strictEqual(compare(p('a.txt'), p('diff.txt')), '違う'));
  t('空のファイル同士は「同じ」', () => assert.strictEqual(compare(p('e1'), p('e2')), '同じ'));
  t('コマンドは、結果の 1 行だけを標準出力に出す', () => {
    const r = run(p('a.txt'), p('diff.txt'));
    assert.strictEqual(r.status, 0); assert.strictEqual(r.stdout, '違う\n');
    assert.strictEqual(run(p('a.txt'), p('ない.txt')).stdout, 'なし\n');
    assert.strictEqual(run(p('a.txt'), p('same.txt')).stdout, '同じ\n');
  });
  t('引数の数の誤りは「使い方:」、書く中身のファイルがないか書く先がフォルダのときは「失敗:」で、終了コード 2', () => {
    // 標準エラーの頭の語で、使い方の誤りと見分けるため。
    const a = run(p('a.txt')); assert.strictEqual(a.status, 2); assert.match(a.stderr, /^使い方:/);
    // 標準エラーの頭の語で、読めないことの誤りと見分けるため。
    const b = run(p('ない.txt'), p('a.txt')); assert.strictEqual(b.status, 2); assert.match(b.stderr, /^失敗:/);
    // 標準エラーの頭の語で、読めないことの誤りと見分けるため。
    const c = run(p('a.txt'), tmp); assert.strictEqual(c.status, 2); assert.match(c.stderr, /^失敗:/);
  });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
