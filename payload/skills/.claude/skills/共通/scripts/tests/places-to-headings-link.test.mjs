#!/usr/bin/env node
// 目的: 置き場の見出しの書き出しを、リンクを通ったパスのスクリプトで実行しても、実体のパスで実行したときと同じ結果を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の shared/書き出す.mjs と 決まり/まとめ.sql/置き場の見出し.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'places-to-headings-link-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const common = path.join(scripts, '../../共通/scripts/shared');
const run = (dir) => spawnSync(process.execPath, [path.join(dir, '書き出す.mjs'), '決まり/まとめ.sql/置き場の見出し.sql', '--スキル', path.join(scripts, '..')], { encoding: 'utf8', cwd: tmp });

test('リンクを通ったパスで実行しても、何もせずに終わらず、実体のパスと同じ終了コード 2 と標準エラーを返す', () => {
  const link = path.join(tmp, 'shared');
  fs.symlinkSync(common, link, 'junction');
  const real = run(common);
  const linked = run(link);
  assert.equal(real.status, 2, real.stderr);
  assert.equal(linked.status, 2, linked.stderr);
  assert.notEqual(linked.stderr, '');
  assert.equal(linked.stderr, real.stderr);
});
