#!/usr/bin/env node
// 目的: write-prep-templates.mjs --files が、スキルが作り直してよいファイルを毎回書き直し、プロジェクトが持つファイルを初回だけ頭の 2 行を付けて書いて上書きせず、雛形の版が新しいときだけ差分を出し、--only で書くファイルを 1 本に絞ることを確かめる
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

test('初回は全部を書き、2 回目はプロジェクトが持つファイルを上書きせず、版が古いときだけ差分を出す', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-files-'));
  try {
    const e2e = path.join(tmp, 'shop-app', 'e2e');
    fs.mkdirSync(e2e, { recursive: true });
    const r1 = run(e2e, '実行のたびに立てて止める');
    assert.equal(r1.status, 0, r1.stderr);
    const users = fs.readFileSync(path.join(e2e, 'lib/users.mjs'), 'utf8');
    assert.ok(users.startsWith('// 雛形: lib/users.mjs の雛形 1.0.0\n// プロジェクトが持つ。スキルは上書きしない\n'), users.slice(0, 120));
    // users.mjs の雛形の addUser と removeUsers が、DB の接続を受けることを確かめるため
    assert.ok(/export async function addUser\(role, db\)/.test(users) && /export async function removeUsers\(db\)/.test(users));
    assert.ok(fs.readFileSync(path.join(e2e, 'package.json'), 'utf8').includes('"name": "shop-app-e2e"'));
    assert.ok(fs.readFileSync(path.join(e2e, 'lib/準備の確かめ.e2e.ts'), 'utf8').includes('`E2E-${id}-`'));
    assert.ok(!fs.existsSync(path.join(e2e, 'cases')));
    assert.ok(fs.readFileSync(path.join(e2e, 'lib/services/db.ts'), 'utf8').includes('立てて止める'));
    // プロジェクトが持つ部品の行を、JSON の字のまま出すことを確かめるため
    assert.ok(/部品: \{"file":"lib\/users\.mjs","template":"lib\/users\.mjs の雛形","version":"1\.0\.0"\}/.test(r1.stdout));

    // プロジェクトが改造したファイルは、2 回目に上書きしない。スキルが作り直してよいファイルは書き直す。
    const mine = users.replace('/* <このアプリで u.username と u.password の利用者を、u.role の役割で、db で追加する> */', 'await db.add(u);');
    fs.writeFileSync(path.join(e2e, 'lib/users.mjs'), mine);
    fs.writeFileSync(path.join(e2e, 'lib/run-e2e.mjs'), '// 手で直した\n');
    const r2 = run(e2e, '起動済みのテスト専用の環境を使う');
    assert.equal(r2.status, 0, r2.stderr);
    assert.equal(fs.readFileSync(path.join(e2e, 'lib/users.mjs'), 'utf8'), mine);
    // プロジェクトが持つファイルを上書きしないことを確かめるため
    assert.ok(/そのまま: lib\/users\.mjs/.test(r2.stdout));
    assert.notEqual(fs.readFileSync(path.join(e2e, 'lib/run-e2e.mjs'), 'utf8'), '// 手で直した\n');
    assert.ok(fs.readFileSync(path.join(e2e, 'lib/services/db.ts'), 'utf8').includes('立てて止める'), '起動済みの形に変えても、プロジェクトが持つ db.ts は上書きしない');

    // 頭の行の版が古いファイルは、上書きせずに差分を出す。
    fs.writeFileSync(path.join(e2e, 'lib/fixtures.ts'), '// 雛形: lib/fixtures.ts の雛形 0.9.0\n// プロジェクトが持つ。スキルは上書きしない\nexport const mine = 1;\n');
    const r3 = run(e2e, '実行のたびに立てて止める');
    // 雛形の版が新しいときに、書いたときの版と今の版を出すことを確かめるため
    assert.ok(/雛形が新しい: lib\/fixtures\.ts\(書いたときの版 0\.9\.0、今の雛形の版 1\.0\.0\)/.test(r3.stdout), r3.stdout);
    // 差分を、ファイルにだけある行の - と、雛形にだけある行の + で出すことを確かめるため
    assert.ok(/^- export const mine = 1;$/m.test(r3.stdout) && /^\+ /m.test(r3.stdout));
    assert.ok(fs.readFileSync(path.join(e2e, 'lib/fixtures.ts'), 'utf8').includes('export const mine = 1;'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('--compare は何も書かずに、ファイルごとに「ない」「同じ」「違う」を出し、プロジェクトが持つファイルは「同じ」とする', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-files-compare-'));
  try {
    const e2e = path.join(tmp, 'shop-app', 'e2e');
    fs.mkdirSync(e2e, { recursive: true });
    const c1 = run('--compare', e2e, '実行のたびに立てて止める');
    assert.equal(c1.status, 0, c1.stderr);
    // 書く前の比べで、準備のファイルが「ない」の行で出ることを確かめるため
    assert.ok(/^ない: package\.json$/m.test(c1.stdout) && /^ない: lib\/users\.mjs$/m.test(c1.stdout) && /^ない: lib\/準備の確かめ\.e2e\.ts$/m.test(c1.stdout) && !/cases\//.test(c1.stdout), c1.stdout);
    assert.deepEqual(fs.readdirSync(e2e), []);
    assert.equal(run(e2e, '実行のたびに立てて止める').status, 0);
    fs.writeFileSync(path.join(e2e, 'lib/run-e2e.mjs'), '// 手で直した\n');
    fs.writeFileSync(path.join(e2e, 'lib/users.mjs'), '// 手で直した\n');
    const c2 = run('--compare', e2e, '実行のたびに立てて止める');
    assert.equal(c2.status, 0, c2.stderr);
    // スキルが作り直してよいファイルの違いを「違う」で出し、書き換えないことを確かめるため
    assert.ok(/^違う: lib\/run-e2e\.mjs$/m.test(c2.stdout) && fs.readFileSync(path.join(e2e, 'lib/run-e2e.mjs'), 'utf8') === '// 手で直した\n', c2.stdout);
    // プロジェクトが持つファイルは書かないので、中身が違っても「同じ」とすることを確かめるため
    assert.ok(/^同じ: lib\/users\.mjs\(プロジェクトが持つ。書かない\)$/m.test(c2.stdout) && /^同じ: package\.json$/m.test(c2.stdout), c2.stdout);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('--only は、--compare の行のパスの 1 本だけを書き、プロジェクトが持つファイルは書かずに部品の行と差分を出す', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-prep-files-only-'));
  try {
    const e2e = path.join(tmp, 'shop-app', 'e2e');
    fs.mkdirSync(e2e, { recursive: true });
    // 雛形と比べて書く step(step 5-1)は、書くファイルごとに 1 件ずつ回すので、1 本だけを書き、ほかのファイルを書かないことを確かめるため
    const r1 = run(e2e, '実行のたびに立てて止める', '--only', 'lib/run-e2e.mjs');
    assert.equal(r1.status, 0, r1.stderr);
    assert.ok(fs.existsSync(path.join(e2e, 'lib/run-e2e.mjs')));
    assert.ok(!fs.existsSync(path.join(e2e, 'package.json')) && fs.readdirSync(path.join(e2e, 'lib')).length === 1);
    const r2 = run(e2e, '実行のたびに立てて止める', '--only', 'package.json');
    assert.equal(r2.status, 0, r2.stderr);
    // 「書いた: 」の行が出て、「部品: 」の行が出ないことを確かめるため
    assert.ok(/^書いた: package\.json/m.test(r2.stdout) && !/^部品: /m.test(r2.stdout), r2.stdout);
    // 中身が同じファイルは、--only でも書かずに「変更なし:」を出すことを確かめるため
    assert.ok(/^変更なし: package\.json$/m.test(run(e2e, '実行のたびに立てて止める', '--only', 'package.json').stdout));
    // プロジェクトが持つファイルは、--compare が「同じ」としても、--only で部品の行と、雛形が新しいときの差分を出すことを確かめるため
    fs.mkdirSync(path.join(e2e, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(e2e, 'lib/fixtures.ts'), '// 雛形: lib/fixtures.ts の雛形 0.9.0\n// プロジェクトが持つ。スキルは上書きしない\nexport const mine = 1;\n');
    // プロジェクトが持つファイルが、「同じ」の行で出ることを確かめるため
    assert.ok(/^同じ: lib\/fixtures\.ts\(プロジェクトが持つ。書かない\)$/m.test(run('--compare', e2e, '実行のたびに立てて止める').stdout));
    const r3 = run(e2e, '実行のたびに立てて止める', '--only', 'lib/fixtures.ts');
    assert.equal(r3.status, 0, r3.stderr);
    // 「部品: 」の行と「雛形が新しい: 」の行が出ることを確かめるため
    assert.ok(/^部品: \{"file":"lib\/fixtures\.ts"/m.test(r3.stdout) && /^雛形が新しい: lib\/fixtures\.ts/m.test(r3.stdout), r3.stdout);
    assert.ok(fs.readFileSync(path.join(e2e, 'lib/fixtures.ts'), 'utf8').includes('export const mine = 1;'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数の誤りは 2 で終わる', () => {
  // --only のパスが書くファイルのどれでもないときと、--compare と組み合わせたときを、呼び出しの誤りとすることを確かめるため
  assert.equal(run(os.tmpdir(), '実行のたびに立てて止める', '--only', 'ない.ts').status, 2);
  assert.equal(run('--compare', os.tmpdir(), '実行のたびに立てて止める', '--only', 'package.json').status, 2);
  assert.equal(run(os.tmpdir(), '実行のたびに立てて止める', '--only').status, 2);
  assert.equal(run().status, 2);
  assert.equal(run('/no/such/e2e', '実行のたびに立てて止める').status, 2);
  assert.equal(run(os.tmpdir(), '別の形').status, 2);
  // テストケースに結び付く準備の確かめを、このスキルが書かないことを確かめるため
  assert.equal(run(os.tmpdir(), '実行のたびに立てて止める', '--case', '結合').status, 2);
});
