#!/usr/bin/env node
// 目的: site.mjs の sample が、md と、設定ファイル 6 本と md のコピーを書き、2 回流して同じ中身になるかを確かめる
// 引数: なし
// 読むもの: assets/ の hugo.toml、theme-sekkei.css、start.html、custom-header.html
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
const run = (args, file = script) => spawnSync(process.execPath, [file, 'sample', ...args], { encoding: 'utf8' });
// ファイルを読む順が OS で変わるので、パスを並べ替え、区切りを「/」にそろえてから比べる。
const snapshot = (dir) => fs.readdirSync(dir, { recursive: true }).sort().filter((f) => fs.statSync(path.join(dir, f)).isFile()).map((f) => [f.split(path.sep).join('/'), fs.readFileSync(path.join(dir, f), 'utf8')]);
try {
  for (const d of ['a', 'b']) {
    const r = run([path.join(tmp, d)]);
    assert.equal(r.status, 0, r.stderr);
  }
  const a = snapshot(path.join(tmp, 'a'));
  assert.deepEqual(a, snapshot(path.join(tmp, 'b')), '2 回流して同じ中身');
  assert.equal(a.length, 8, 'md、md のコピー、設定ファイル 6 本');
  assert.ok(a.find(([f]) => f === '注文の流れ-html/hugo.toml')[1].includes('title = "注文の流れ"'));
  assert.equal(run([path.join(tmp, 'a')]).status, 5, 'すでにあるときは書かない');
  assert.equal(run([]).status, 2);
  // シンボリックリンクを通ったパスで実行しても、何もせずに終わらない。
  fs.symlinkSync(path.dirname(script), path.join(tmp, 'link'), 'junction');
  assert.equal(run([], path.join(tmp, 'link', 'site.mjs')).status, 2, 'リンク越しでも動く');
  console.log('make-sample.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
