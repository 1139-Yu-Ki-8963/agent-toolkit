#!/usr/bin/env node
// 目的: find-inputs.mjs が、入力を決められるときに css と版を出し、DESIGN.md がない、画面の見た目の現状調査結果がない、画面の見た目の現状調査結果の sha256 が今のファイルと違うときに、終了コード 1 と中止の理由を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-inputs.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture } from '../make-sample.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'dsh-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, ...a) => spawnSync(process.execPath, [path.join(HERE, '..', name), ...a], { encoding: 'utf8' });
let n = 0;
const fixture = () => writeFixture(path.join(tmp, 'p' + (++n)));

test('最も新しい画面の見た目の現状調査結果を読み、リポジトリの中の css だけを決める', () => {
  const p = fixture();
  const r = run('find-inputs.mjs', p);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.css, [`${p}/app/css/main.css`]);
  assert.match(j['画面の見た目の現状調査結果.json'], /2026-01-10-0900\/画面の見た目の現状調査結果\.json$/);
  assert.match(j.版['DESIGN.md'], /^[0-9a-f]{12}$/);
});

test('DESIGN.md がないときは中止し、generating-design-md-from-inventory を案内する', () => {
  const p = fixture();
  fs.rmSync(path.join(p, 'DESIGN.md'));
  const r = run('find-inputs.mjs', p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: DESIGN\.md .+がない。\nユーザーが次にすること: generating-design-md-from-inventory/);
});

test('画面の見た目の現状調査結果がないときは中止し、reporting-repository-design-inventory を案内する', () => {
  const p = fixture();
  fs.rmSync(path.join(p, 'design-inventory-results'), { recursive: true });
  const r = run('find-inputs.mjs', p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ユーザーが次にすること: reporting-repository-design-inventory/);
});

test('画面の見た目の現状調査結果の sha256 が今のファイルと違うときは中止する', () => {
  const p = fixture();
  fs.appendFileSync(path.join(p, 'app', 'css', 'main.css'), '.x{}\n');
  const r = run('find-inputs.mjs', p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 画面の見た目の現状調査結果\.json の sha256 が今のファイルと違う\(app\/css\/main\.css\)/);
  assert.match(r.stderr, /画面の見た目の現状調査を流し直してから/);
});

test('決定の記録がないときは、決定の記録を null にして続ける', () => {
  const p = fixture();
  fs.rmSync(path.join(p, 'DESIGN.mdの決定の記録.md'));
  const r = run('find-inputs.mjs', p);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).決定の記録, null);
});

const editInventory = (p, edit) => {
  const f = path.join(p, 'design-inventory-results', '2026-01-10-0900', '画面の見た目の現状調査結果.json');
  const inv = JSON.parse(fs.readFileSync(f, 'utf8'));
  edit(inv);
  fs.writeFileSync(f, JSON.stringify(inv));
};

test('読み込みの先がプロジェクトの中にないときは中止し、先を確かめるよう案内する', () => {
  const p = fixture();
  editInventory(p, (inv) => { inv['外部']['読み込み'][0]['先'] = '/css/none.css'; });
  const r = run('find-inputs.mjs', p);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ユーザーが次にすること: 画面の見た目の現状調査結果\.json の外部の読み込みの \/css\/none\.css と、そのファイルがプロジェクトの中にあるかを確かめる/);
});

test('stylesheet の読み込みが 0 件のときは、css を空にして続ける', () => {
  const p = fixture();
  editInventory(p, (inv) => { inv['外部']['読み込み'] = []; });
  const r = run('find-inputs.mjs', p);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).css, []);
});

test('引数がないときは、終了コード 2', () => {
  assert.equal(run('find-inputs.mjs').status, 2);
});
