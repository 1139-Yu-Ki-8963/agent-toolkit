#!/usr/bin/env node
// 目的: 決まり/find-inventory.sql が、最も新しい画面の見た目の現状調査結果を選び、DESIGN.md がなくても合格し、sha256 の違いと画面の見た目の現状調査結果がないときに中止することと、テストの架空の画面の見た目の現状調査結果.json が決めた形のキーを持つことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/find-inventory.sql と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture } from '../make-sample.mjs';
import { shapeLines } from '../read-decisions.mjs';
import { inventoryLinks } from '../../../共通/scripts/inventory-file.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../共通/scripts/shared/書き出す.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-inventory-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, '決まり/find-inventory.sql', ...a.map((x) => `プロジェクト:=${x}`)], { encoding: 'utf8' });

const INV = ['design-inventory-results', '2026-01-10-0900', '画面の見た目の現状調査結果.json'];

test('架空の画面の見た目の現状調査結果.json は、形のファイルとつながりの一覧に合い、内容の番号を持つ', { skip: AJV_SKIP }, () => {
  const project = writeFixture(path.join(D, 'shape'));
  const file = path.join(project, ...INV);
  assert.deepEqual(shapeLines('画面の見た目の現状調査結果', file), []);
  assert.deepEqual(inventoryLinks(file, project).lines, []);
  const inv = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.match(inv['部品'][0]['内容の番号'], /^p-[0-9a-f]{16}$/);
  assert.match(inv['値']['色'][0]['内容の番号'], /^v-[0-9a-f]{16}$/);
  assert.match(inv['部品のまとまり'][0]['内容の番号'], /^g-[0-9a-f]{16}$/);
});

test('最も新しい画面の見た目の現状調査結果を選び、DESIGN.md がなくても合格し、sha256 の違いと画面の見た目の現状調査結果がないときは中止する', { skip: AJV_SKIP }, () => {
  const project = writeFixture(path.join(D, 'find'));
  const old = path.join(project, 'design-inventory-results', '2025-01-01-0000');
  fs.mkdirSync(old);
  fs.writeFileSync(path.join(old, '画面の見た目の現状調査結果.json'), '{ 壊れた古い画面の見た目の現状調査結果');
  let r = run(project);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).css.length, 1);
  assert.equal(JSON.parse(r.stdout).フォルダ, path.join(project, 'design-inventory-results', '2026-01-10-0900').split(path.sep).join('/'));
  fs.appendFileSync(path.join(project, 'css', 'main.css'), '/* 変えた */');
  r = run(project);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 画面の見た目の現状調査結果\.json の sha256 が今のファイルと違う/);
  r = run(D);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /下にフォルダがない/);
  assert.equal(run().status, 2);
});

test('形のファイルに合わないときと、引用がプロジェクトのファイルの行にないときは、中止する(sha256 を見る前に)', { skip: AJV_SKIP }, () => {
  const project = writeFixture(path.join(D, 'bad'));
  const file = path.join(project, ...INV);
  const original = fs.readFileSync(file, 'utf8');
  const edit = (fn) => { const j = JSON.parse(original); fn(j); fs.writeFileSync(file, JSON.stringify(j, null, 2)); return run(project); };
  let r = edit((j) => { delete j['部品のまとまり']; });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 画面の見た目の現状調査結果\.json .*が、形のファイルかつながりの一覧と合わない.*\/部品のまとまり: 必須の欄がない/);
  r = edit((j) => { j['部品'][0]['内容の番号'] = 'C001'; });
  assert.match(r.stderr, /内容の番号: 値が正規表現/);
  r = edit((j) => { j['引用の一覧'][0]['引用'] = ':root{--other:#000}'; });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /\/引用の一覧\/0\/引用: .*に引用がない/);
  r = edit((j) => { j['調べた範囲']['ファイル'][0]['sha256'] = 'x'; });
  assert.match(r.stderr, /sha256/);
  r = edit((j) => { j['部品'][0]['出現'][0]['引用の番号'] = ['Q99999']; });
  assert.match(r.stderr, /Q99999 が、引用の一覧の id にない/);
  r = edit((j) => { delete j['引用の一覧']; });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*古い形.*\nユーザーが次にすること: .*reporting-repository-design-inventory で画面の見た目の現状調査を流し直す/);
});
