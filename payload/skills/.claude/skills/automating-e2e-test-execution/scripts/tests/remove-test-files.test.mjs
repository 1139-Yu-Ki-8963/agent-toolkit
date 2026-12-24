#!/usr/bin/env node
// 目的: remove-test-files.mjs が、試しのファイルの置き場とテストのファイルだけを消して 0 で終わり、ほかの形のパスと引数の誤りを 2 で断って「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の remove-test-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'remove-test-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'remove-test-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (rel, s = 'x\n') => { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), s); };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', cwd: tmp });
// 中止のときの「理由: 」と「ユーザーが次にすること: 」の連続する 2 行を見分ける
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('試しのファイルの置き場と、テストのファイルを消し、ほかのファイルを残す', () => {
  put('work/.e2e/try-files/試し-結合-TC-001.e2e.ts');
  put('work/.e2e/try-files/試し-TC-002.e2e.ts', "test('試し 結合-TC-002 一覧', () => {});\n");
  put('cases/結合/結合-TC-009.e2e.ts');
  put('cases/結合/結合-TC-001.e2e.ts');
  const r = run('結合', 'work/.e2e/try-files/試し-結合-TC-001.e2e.ts', 'work/.e2e/try-files/試し-TC-002.e2e.ts', 'cases/結合/結合-TC-009.e2e.ts');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'work/.e2e/try-files')), []);
  assert.equal(fs.existsSync(path.join(tmp, 'cases/結合/結合-TC-009.e2e.ts')), false);
  assert.equal(fs.existsSync(path.join(tmp, 'cases/結合/結合-TC-001.e2e.ts')), true);
  // 消した TC-009 のファイルが「消した: 」の行に出ることを確かめる
  assert.match(r.stdout, /^消した: cases\/結合\/結合-TC-009\.e2e\.ts$/m);
});

test('はじめからないパスは、消したとして 0 で終わる', () => {
  assert.equal(run('結合', 'cases/結合/結合-TC-404.e2e.ts').status, 0);
});

test('受ける形でないパスと、引数の誤りは 2 で、2 行を出し、何も消さない', () => {
  put('cases/結合/突き合わせ.md');
  let r = run('結合', 'cases/結合/突き合わせ.md');
  assert.equal(r.status, 2);
  twoLines(r);
  assert.equal(fs.existsSync(path.join(tmp, 'cases/結合/突き合わせ.md')), true);
  r = run('結合', 'cases/結合/../../x/結合-a.e2e.ts');
  assert.equal(r.status, 2);
  r = run('結合');
  assert.equal(r.status, 2);
  twoLines(r);
});

test('ほかの工程と工程の決まらない試しのファイルと、置き場のフォルダは 2 で断り、何も消さない', () => {
  put('work/.e2e/try-files/試し-単体-TC-001.e2e.ts');
  put('work/.e2e/try-files/試し-TC-003.e2e.ts', "test('試し 単体-TC-003 一覧', () => {});\n");
  put('work/.e2e/try-files/試し-TC-004.e2e.ts');
  for (const p of ['work/.e2e/try-files/試し-単体-TC-001.e2e.ts', 'work/.e2e/try-files/試し-TC-003.e2e.ts', 'work/.e2e/try-files/試し-TC-004.e2e.ts', 'work/.e2e/try-files']) {
    const r = run('結合', p);
    assert.equal(r.status, 2, p);
    twoLines(r);
    assert.equal(fs.existsSync(path.join(tmp, p)), true, p);
  }
});

test('.ts でない試しのファイルと、試し- で始まるフォルダは、消さずに案内して 0', () => {
  put('work/.e2e/try-files/試し-結合-TC-005.e2e.js');
  put('work/.e2e/try-files/試し-結合-TC-006.e2e.ts/a.txt');
  put('work/.e2e/try-files/試し-控え/a.txt');
  const paths = ['work/.e2e/try-files/試し-結合-TC-005.e2e.js', 'work/.e2e/try-files/試し-結合-TC-006.e2e.ts', 'work/.e2e/try-files/試し-控え/'];
  const r = run('結合', ...paths);
  assert.equal(r.status, 0, r.stderr);
  for (const p of paths) {
    assert.ok(r.stdout.includes(`案内: ${p}: 試しのファイルの形`), r.stdout);
    assert.equal(fs.existsSync(path.join(tmp, p)), true, p);
  }
});
