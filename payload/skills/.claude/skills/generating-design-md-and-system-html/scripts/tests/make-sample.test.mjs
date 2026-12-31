#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに、架空のプロジェクトと決定の記録と DESIGN.md とデザインシステムの HTML を、日時と乱数なしで同じ中身に書くことと、引数の誤りで終了コード 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs と 決まり/check-html.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHtml } from './html-points.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const S = path.join(HERE, '..', 'make-sample.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-make-sample-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const html = (d) => path.join(d, 'sample-project', 'design-system-results', '2026-12-04-1030', 'デザインシステム.html');

test('見本を書き、HTML が確かめを通り、2 回書いても同じ中身になる', { skip: AJV_SKIP }, () => {
  const a = path.join(D, 'a');
  const b = path.join(D, 'b');
  assert.equal(spawnSync(process.execPath, [S, a], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [S, b], { encoding: 'utf8' }).status, 0);
  for (const f of ['DESIGN.md', 'DESIGN.mdの決定の記録.json']) assert.equal(fs.readFileSync(path.join(a, 'sample-project', f), 'utf8'), fs.readFileSync(path.join(b, 'sample-project', f), 'utf8'));
  assert.equal(fs.readFileSync(html(a), 'utf8'), fs.readFileSync(html(b), 'utf8'));
  assert.deepEqual(checkHtml(fs.readFileSync(html(a), 'utf8'), path.join(a, 'sample-project')), []);
  assert.equal(fs.readFileSync(path.join(path.dirname(html(a)), '.gitignore'), 'utf8'), '*\n');
  assert.match(fs.readFileSync(path.join(a, 'sample-project', 'DESIGN.md'), 'utf8'), /^---\nversion: alpha\n/);
});

test('引数の誤りのときは、終了コード 2 と中止の 2 行を出す', () => {
  const r = spawnSync(process.execPath, [S], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
});
