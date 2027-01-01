#!/usr/bin/env node
// 目的: write-prep-templates.mjs --files が、cases/<工程>/ の行ごとの準備の確かめを雛形から書き、中身が同じときは書かず、--compare で今の中身と比べた結果だけを出し、--only で書くファイルを 1 本に絞ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の write-prep-templates.mjs --files と、assets/ の雛形
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/write-prep-templates.mjs');
const run = (...a) => spawnSync(process.execPath, [script, '--files', ...a], { encoding: 'utf8' });

test('--case の工程の行ごとの準備の確かめだけを書き、2 回目は中身が同じなら書かず、手で直したものは書き直す', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-files-'));
  try {
    const e2e = path.join(tmp, 'shop-app', 'e2e');
    fs.mkdirSync(e2e, { recursive: true });
    const r1 = run(e2e, '--case', '結合');
    assert.equal(r1.status, 0, r1.stderr);
    const target = path.join(e2e, 'cases/結合/準備の確かめ.e2e.ts');
    assert.ok(fs.existsSync(target));
    // lib/ の下と直下のファイルは、setting-up-e2e-test-harness が書くので、このスクリプトは書かないことを確かめるため
    assert.deepEqual(fs.readdirSync(e2e), ['cases']);
    // 出力に、書いたファイルと作り直してよい旨の行が出ることを確かめるため
    assert.ok(/^書いた: cases\/結合\/準備の確かめ\.e2e\.ts\(スキルが作り直してよい。<…> を、準備情報の値で埋める\)$/m.test(r1.stdout), r1.stdout);
    // 2 回目の出力が「変更なし」になることを確かめるため
    assert.ok(/^変更なし: cases\/結合\/準備の確かめ\.e2e\.ts$/m.test(run(e2e, '--case', '結合').stdout));
    fs.writeFileSync(target, '// 手で直した\n');
    assert.equal(run(e2e, '--case', '結合').status, 0);
    assert.notEqual(fs.readFileSync(target, 'utf8'), '// 手で直した\n');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('--compare は何も書かずに、ファイルごとに「ない」「同じ」「違う」を出す', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-files-compare-'));
  try {
    const e2e = path.join(tmp, 'shop-app', 'e2e');
    fs.mkdirSync(e2e, { recursive: true });
    const c1 = run('--compare', e2e, '--case', '結合');
    assert.equal(c1.status, 0, c1.stderr);
    // 書く前の比較が「ない」になることを確かめるため
    assert.ok(/^ない: cases\/結合\/準備の確かめ\.e2e\.ts$/m.test(c1.stdout), c1.stdout);
    assert.deepEqual(fs.readdirSync(e2e), []);
    assert.equal(run(e2e, '--case', '結合').status, 0);
    // 書いたあとの比較が「同じ」になることを確かめるため
    assert.ok(/^同じ: cases\/結合\/準備の確かめ\.e2e\.ts$/m.test(run('--compare', e2e, '--case', '結合').stdout));
    fs.writeFileSync(path.join(e2e, 'cases/結合/準備の確かめ.e2e.ts'), '// 手で直した\n');
    const c2 = run('--compare', e2e, '--case', '結合');
    // スキルが作り直してよいファイルの違いを「違う」で出し、書き換えないことを確かめるため
    assert.ok(/^違う: cases\/結合\/準備の確かめ\.e2e\.ts$/m.test(c2.stdout) && fs.readFileSync(path.join(e2e, 'cases/結合/準備の確かめ.e2e.ts'), 'utf8') === '// 手で直した\n', c2.stdout);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('--only は、--compare の行のパスの 1 本だけを書く', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-files-only-'));
  try {
    const e2e = path.join(tmp, 'shop-app', 'e2e');
    fs.mkdirSync(e2e, { recursive: true });
    // 雛形と比べて書く step は、書くファイルごとに 1 件ずつ回すので、--only のパスを書くことを確かめるため
    const r1 = run(e2e, '--case', '結合', '--only', 'cases/結合/準備の確かめ.e2e.ts');
    assert.equal(r1.status, 0, r1.stderr);
    assert.ok(fs.existsSync(path.join(e2e, 'cases/結合/準備の確かめ.e2e.ts')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数の誤りは 2 で終わる', () => {
  // --case がないときと、--only のパスが書くファイルのどれでもないときと、--compare と組み合わせたときを、呼び出しの誤りとすることを確かめるため
  assert.equal(run(os.tmpdir()).status, 2);
  assert.equal(run(os.tmpdir(), '実行のたびに立てて止める').status, 2);
  assert.equal(run(os.tmpdir(), '--case', '結合', '--only', 'ない.ts').status, 2);
  assert.equal(run('--compare', os.tmpdir(), '--case', '結合', '--only', 'cases/結合/準備の確かめ.e2e.ts').status, 2);
  assert.equal(run(os.tmpdir(), '--case', '結合', '--only').status, 2);
  assert.equal(run().status, 2);
  assert.equal(run('/no/such/e2e', '--case', '結合').status, 2);
  assert.equal(run(os.tmpdir(), '--case').status, 2);
});
