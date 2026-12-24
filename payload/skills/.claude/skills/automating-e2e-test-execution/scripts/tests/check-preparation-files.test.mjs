#!/usr/bin/env node
// 目的: check-preparation-files.mjs が、テスト準備の一式のファイルがすべてあるときに 0、工程が「読めない」ときと足りないファイルがあるとき(e2e のフォルダがないときを含む)に 1、呼び出しの誤りに 2 で終わり、中止のときに「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-preparation-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-preparation-files.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-preparation-files-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const FILES = ['info/準備情報.json', 'cases/結合/テストケースの場所.json', 'cases/結合/テストデータの計画.json', 'cases/結合/突き合わせ.json', 'package.json', '.npmrc', 'package-lock.json', 'e2e.config.ts', 'lib/services/app/app.ts', 'lib/data.ts', 'lib/fixtures.ts', 'lib/auth.setup.e2e.ts', 'lib/users.mjs'];
// テスト準備の一式を持つ e2e のフォルダを作る。skip のファイルは置かない。
const make = (skip = []) => {
  const e2e = path.join(fs.mkdtempSync(path.join(tmp, 'app-')), 'e2e');
  for (const f of FILES.filter((x) => !skip.includes(x))) { fs.mkdirSync(path.dirname(path.join(e2e, f)), { recursive: true }); fs.writeFileSync(path.join(e2e, f), 'x\n'); }
  return e2e;
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', cwd: tmp });
// 中止の出力が、理由とユーザーが次にすることの 2 行を持つことを確かめるため
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const MD = 'docs/テストケース-結合.json';

test('すべてのファイルがあるときは 0 で、あったファイルの数の 1 行を出す', () => {
  const r = run(make(), '結合', MD);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'あったファイル: 13 件(見たファイル 13 件)');
});

test('node_modules がシンボリックリンクのときは、package-lock.json がなくても 0 で、ないときは 1', () => {
  const e2e = make(['package-lock.json']);
  let r = run(e2e, '結合', MD);
  assert.equal(r.status, 1);
  // 足りないファイルが 1 つのときに、その名前を理由に出すことを確かめるため
  assert.match(r.stderr, /^理由: テスト準備の一式に、足りないファイル package-lock\.json がある。$/m);
  fs.mkdirSync(path.join(tmp, 'shared-node_modules'), { recursive: true });
  fs.symlinkSync(path.join(tmp, 'shared-node_modules'), path.join(e2e, 'node_modules'));
  r = run(e2e, '結合', MD);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'あったファイル: 12 件(見たファイル 12 件)');
});

test('足りないファイルがあるときは 1 で、足りないファイルを読点で並べた 2 行を出す', () => {
  const r = run(make(['cases/結合/突き合わせ.json', 'lib/services/app/app.ts', 'lib/users.mjs']), '結合', MD);
  assert.equal(r.status, 1);
  twoLines(r);
  // 足りないファイルが複数のときに、すべての名前を理由に並べることを確かめるため
  assert.match(r.stderr, /^理由: テスト準備の一式に、足りないファイル cases\/結合\/突き合わせ\.json、lib\/services\/ の下の \.ts、lib\/users\.mjs がある。$/m);
  // 次にすることが、足りないファイルの場所に応じたスキルを案内することを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: setting-up-e2e-test-data でテスト準備をしてから\(足りないファイルが `cases\/結合\/` の外にあるときは、先に setting-up-e2e-test-harness で E2E テストを実行する仕組みを作ってから\)、もう一度依頼する。$/m);
  assert.equal(r.stdout.trim(), 'あったファイル: 10 件(見たファイル 13 件)');
});

test('lib/services/ の下に .ts でないファイルだけがあるときは、.ts が足りないとする', () => {
  const e2e = make(['lib/services/app/app.ts']);
  fs.mkdirSync(path.join(e2e, 'lib', 'services'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'lib', 'services', 'README.JSON'), 'x\n');
  const r = run(e2e, '結合', MD);
  assert.equal(r.status, 1);
  // services に .ts がないときに、足りないと出すことを確かめるため
  assert.match(r.stderr, /足りないファイル lib\/services\/ の下の \.ts がある。/);
});

test('e2e のフォルダがないときは、すべてのファイルが足りないとして 1', () => {
  const r = run(path.join(tmp, 'ない', 'e2e'), '結合', MD);
  assert.equal(r.status, 1);
  twoLines(r);
  assert.equal(r.stdout.trim(), 'あったファイル: 0 件(見たファイル 13 件)');
  // 求めるファイルが 1 つもないときに、足りないファイルを並べることを確かめるため
  assert.match(r.stderr, /足りないファイル info\/準備情報\.json、cases\/結合\/テストケースの場所\.json、cases\/結合\/テストデータの計画\.json、.*lib\/users\.mjs がある。/);
});

test('工程が「読めない」ときは 1 で、JSON のパスを持つ 2 行を出し、ファイルを見ない', () => {
  const r = run(make(), '読めない', MD);
  assert.equal(r.status, 1);
  twoLines(r);
  // テストケースの JSON の工程が読めないときに、理由を出すことを確かめるため
  assert.match(r.stderr, /^理由: docs\/テストケース-結合\.json を読めないか、欄「工程」が決まった値\(単体、結合、総合\)でない。$/m);
  // 次にすることが、JSON の作成とテスト準備を案内することを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: designing-black-box-test-cases でテストケースの JSON を作って承認し、setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する。$/m);
  assert.equal(r.stdout, '');
});

test('引数が足りないか多いときと、工程が区切りの字を持つか . で始まるときは 2 で、2 行を出す', () => {
  const e2e = make();
  for (const a of [[e2e, '結合'], [e2e, '結合', MD, 'x'], [e2e, '../x', MD], [e2e, '.x', MD]]) {
    const r = run(...a);
    assert.equal(r.status, 2, a.join(' '));
    twoLines(r);
  }
});
