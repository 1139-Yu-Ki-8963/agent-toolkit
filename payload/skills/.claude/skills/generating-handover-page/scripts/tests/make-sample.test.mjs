#!/usr/bin/env node
// 目的: make-sample.mjs が、架空の一式と説明の HTML を書き、その HTML がブラウザを使わない確かめに合格するかを確かめる
// 引数: なし
// 読むもの: ../make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { staticChecks } from '../check-page.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { run } from './kit.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-sample-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('架空の一式と、合格する HTML を書く', { skip: AJV_SKIP }, () => {
  assert.equal(run('make-sample.mjs', [tmp]).status, 0);
  const html = fs.readFileSync(path.join(tmp, 'これだけお読みください.html'), 'utf8');
  assert.deepEqual(staticChecks(html, tmp).filter((r) => r.問題.length), []);
});

for (const type of ['規約', '混在']) {
  test(`${type}の架空の一式も、合格する HTML を書く`, { skip: AJV_SKIP }, () => {
    const dir = path.join(tmp, type);
    const r = run('make-sample.mjs', [dir, type]);
    assert.equal(r.status, 0, r.stderr);
    const html = fs.readFileSync(path.join(dir, 'これだけお読みください.html'), 'utf8');
    assert.deepEqual(staticChecks(html, dir).filter((x) => x.問題.length), []);
  });
}

test('引数の誤りは 2', () => {
  assert.equal(run('make-sample.mjs', []).status, 2);
  assert.equal(run('make-sample.mjs', [tmp, 'ほか']).status, 2);
});

test('書けないときは、書くフォルダの直し方だけを出す', () => {
  const file = path.join(tmp, 'ファイル');
  fs.writeFileSync(file, 'x');
  const r = run('make-sample.mjs', [file]);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.startsWith('理由: 見本を書けない') && r.stderr.includes('書けるか') && !r.stderr.includes('Ajv'), r.stderr);
});
