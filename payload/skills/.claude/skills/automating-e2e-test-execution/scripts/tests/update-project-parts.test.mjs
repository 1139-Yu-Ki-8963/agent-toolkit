#!/usr/bin/env node
// 目的: update-project-parts.mjs が、持ち主の行を持つプロジェクトの部品の件だけを書き換え、ない件を足し、持ち主の行がない部品とプロジェクトの部品でないパスを断るかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の update-project-parts.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'update-project-parts.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'update-project-parts-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 部品の頭の 2 行を、定義の projectHeader の形(雛形の行と持ち主の行)にする。
const HEAD = '// 雛形: fixtures の雛形 1.0.0\n// プロジェクトが持つ。スキルは上書きしない\n';
const make = () => {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  fs.mkdirSync(path.join(e2e, 'info'));
  fs.mkdirSync(path.join(e2e, 'lib'));
  fs.writeFileSync(path.join(e2e, 'info', '準備情報.json'), JSON.stringify({ meta: {}, プロジェクトが持つ部品: [{ file: 'lib/fixtures.ts', template: 'fixtures の雛形', version: '1.0.0', wrote: '雛形のまま', lastCheck: '合格' }] }));
  fs.writeFileSync(path.join(e2e, 'lib', 'fixtures.ts'), `${HEAD}export const x = 1;\n`);
  fs.writeFileSync(path.join(e2e, 'lib', 'orders.ts'), `${HEAD}export const y = 1;\n`);
  // lib/data.ts は、持ち主の行を持たず、定義で持ち主がプロジェクトでない置き場の部品として置く。
  fs.writeFileSync(path.join(e2e, 'lib', 'data.ts'), 'export const z = 1;\n');
  return e2e;
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const parts = (e2e) => JSON.parse(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8')).プロジェクトが持つ部品;

test('例 1(図書の貸し出し): 既にある件の wrote と lastCheck だけを書き換え、雛形と版は残す', () => {
  const e2e = make();
  const r = run(e2e, 'lib/fixtures.ts', '貸し出し中の本を作る fixture を足した', '合格');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(parts(e2e), [{ file: 'lib/fixtures.ts', template: 'fixtures の雛形', version: '1.0.0', wrote: '貸し出し中の本を作る fixture を足した', lastCheck: '合格' }]);
});

test('例 2(注文の一覧): ない件(lib/<部品>.ts)は、雛形と版を「なし」にして足す', () => {
  const e2e = make();
  assert.equal(run(e2e, 'lib/orders.ts', '注文を作る関数を書いた', '不合格: 準備の検査 5 が 1').status, 0);
  assert.deepEqual(parts(e2e)[1], { file: 'lib/orders.ts', template: 'なし', version: 'なし', wrote: '注文を作る関数を書いた', lastCheck: '不合格: 準備の検査 5 が 1' });
});

test('持ち主の行がない部品と、持ち主がプロジェクトでない置き場は終了コード 1 で書かない', () => {
  const e2e = make();
  fs.writeFileSync(path.join(e2e, 'lib', 'fixtures.ts'), 'export const x = 1;\n');
  assert.equal(run(e2e, 'lib/fixtures.ts', '直した', '合格').status, 1);
  assert.equal(run(e2e, 'lib/data.ts', '直した', '合格').status, 1);
  assert.equal(parts(e2e)[0].wrote, '雛形のまま');
});

test('持ち主がプロジェクトでも、このスキルに作るか書き換えるの扱いがない置き場(lib/users.mjs)は終了コード 1 で書かない', () => {
  const e2e = make();
  fs.writeFileSync(path.join(e2e, 'lib', 'users.mjs'), `${HEAD}export const userFor = (n) => n;\n`);
  const r = run(e2e, 'lib/users.mjs', '利用者の引き方を直した', '合格');
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /このスキルに作るか書き換えるの扱いがある置き場にない/);
  assert.equal(parts(e2e).length, 1);
});

test('結果の値の誤りと、引数の数の誤りは終了コード 2', () => {
  const e2e = make();
  assert.equal(run(e2e, 'lib/fixtures.ts', '直した', 'たぶん合格').status, 2);
  assert.equal(run(e2e, 'lib/fixtures.ts').status, 2);
});
