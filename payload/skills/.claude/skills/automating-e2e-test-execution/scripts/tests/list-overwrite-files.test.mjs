#!/usr/bin/env node
// 目的: list-overwrite-files.mjs が、テストのファイルの案から、上書き、削除、作り直しの件を、探す範囲の中だけで見分けて 1 件 1 行で出し、削除があれば 5、上書きか作り直しだけなら 4、0 件なら 0、呼び出しの誤りと読めないファイルは 2 で終わり、2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の list-overwrite-files.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { caseJsonTextFromMd } from './case-fixture.mjs';
import { writeIdCaseSet, writeMatch } from './case-fixture.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'list-overwrite-files.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-overwrite-files-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s = 'x\n') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
// 例(図書の貸し出しと返却): 元のテストケースの JSON は TC-01、TC-08、TC-22 の 3 行。TC-08 と TC-22 は実行しない行。
const make = () => {
  const repo = fs.mkdtempSync(path.join(tmp, 'app-'));
  const e2e = path.join(repo, 'e2e');
  writeIdCaseSet(e2e, ['TC-01', 'TC-08', 'TC-22']);
  return e2e;
};
const plan = (e2e, obj) => { const p = path.join(e2e, '..', `plan-${Math.random().toString(36).slice(2)}.json`); w(p, typeof obj === 'string' ? obj : JSON.stringify(obj)); return p; };
const PLAN = { 工程: '結合', 戻ったとき: false, テストのファイル: [], 部品: [], 実行しない行: ['TC-08', 'TC-22'], 実行しない行の提案: [], 決まらない: [] };
const run = (e2e, ...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', cwd: e2e });
// 中止のときの「理由: 」と「ユーザーが次にすること: 」の連続する 2 行を見分ける
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('戻ったときが false: テストのファイルを上書きか削除に分け、試しのファイルの置き場、仕分け、実行の結果の 5 つのフォルダを出し、削除があるので 5', () => {
  const e2e = make();
  for (const f of ['cases/結合/結合-TC-01.e2e.ts', 'cases/結合/結合-TC-08.e2e.ts', 'cases/結合/結合-TC-99.e2e.ts', 'cases/結合/仕分け.json', 'cases/結合/準備の確かめ.e2e.ts', 'cases/結合/試し-TC-01.e2e.ts', 'cases/単体/単体-TC-01.e2e.ts', 'work/.e2e/try-files/試し-結合-TC-01.e2e.ts', 'work/.e2e/try-files/試し-単体-TC-01.e2e.ts', 'work/.e2e/try-files/試し-TC-08.e2e.ts', 'work/results/all-1/report.json', 'work/results/retry/report.json', 'work/results/setup/report.json', 'work/results/prep/report.json']) w(path.join(e2e, f));
  const r = run(e2e, '結合', plan(e2e, PLAN));
  assert.equal(r.status, 5, r.stderr);
  // 工程の分からない試しのファイルが、案内の行に出ることを確かめる
  assert.match(r.stderr, /^案内: work\/\.e2e\/try-files\/試し-TC-08\.e2e\.ts: 試しのファイルの工程が決まらない/m);
  assert.deepEqual(r.stdout.trim().split('\n'), [
    '上書き: cases/結合/結合-TC-01.e2e.ts',
    '削除: cases/結合/結合-TC-08.e2e.ts',
    '削除: cases/結合/結合-TC-99.e2e.ts',
    '削除: work/.e2e/try-files/試し-結合-TC-01.e2e.ts',
    '作り直し: cases/結合/仕分け.json',
    '上書き: work/results/all-1/',
    '上書き: work/results/retry/',
  ]);
});

test('戻ったときが false: 削除が 0 件で、上書きか作り直しがあれば 4', () => {
  const e2e = make();
  w(path.join(e2e, 'cases/結合/結合-TC-01.e2e.ts'));
  w(path.join(e2e, 'work/results/single/結合-TC-01/report.json'));
  const r = run(e2e, '結合', plan(e2e, PLAN));
  assert.equal(r.status, 4, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), ['上書き: cases/結合/結合-TC-01.e2e.ts', '上書き: work/results/single/']);
});

test('どの件もないときは 0 で、何も出さない', () => {
  const e2e = make();
  const r = run(e2e, '結合', plan(e2e, PLAN));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('戻ったときが true: 実行しない行のテストのファイルだけを削除にし、ほかの件を出さない', () => {
  const e2e = make();
  for (const f of ['cases/結合/結合-TC-01.e2e.ts', 'cases/結合/結合-TC-22.e2e.ts', 'cases/結合/仕分け.json', 'work/.e2e/try-files/a.ts', 'work/results/all-1/report.json']) w(path.join(e2e, f));
  let r = run(e2e, '結合', plan(e2e, { ...PLAN, 戻ったとき: true }));
  assert.equal(r.status, 5, r.stderr);
  assert.equal(r.stdout, '削除: cases/結合/結合-TC-22.e2e.ts\n');
  fs.rmSync(path.join(e2e, 'cases/結合/結合-TC-22.e2e.ts'));
  r = run(e2e, '結合', plan(e2e, { ...PLAN, 戻ったとき: true, 実行しない行: ['TC-22', '../x'] }));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('引数の誤り、読めない JSON、工程の食い違い、欄の形の誤り、読めない場所のファイルは 2 で、2 行を出す', () => {
  const e2e = make();
  let r = run(e2e, '結合');
  assert.equal(r.status, 2);
  twoLines(r);
  r = run(e2e, '../x', plan(e2e, PLAN));
  assert.equal(r.status, 2);
  twoLines(r);
  r = run(e2e, '結合', plan(e2e, '{ 壊れた'));
  assert.equal(r.status, 2);
  twoLines(r);
  r = run(e2e, '単体', plan(e2e, PLAN));
  assert.equal(r.status, 2);
  // 「単体」の工程の呼び出しで、理由の行が欄「工程」を示すことを確かめる
  assert.match(r.stderr, /^理由: .*欄「工程」/m);
  r = run(e2e, '結合', plan(e2e, { ...PLAN, 戻ったとき: 'no' }));
  assert.equal(r.status, 2);
  twoLines(r);
  fs.rmSync(path.join(e2e, 'cases/結合/テストケースの場所.json'));
  r = run(e2e, '結合', plan(e2e, PLAN));
  assert.equal(r.status, 2);
  // 場所のファイルがないとき、理由の行がファイル名を示すことを確かめる
  assert.match(r.stderr, /^理由: .*テストケースの場所\.json/m);
  twoLines(r);
});

test('.ts でない試しのファイルと、試し- で始まるフォルダは、削除の件にせず、標準エラーに案内を出す', () => {
  const e2e = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'list-odd-'));
  const put = (rel, s) => { fs.mkdirSync(path.dirname(path.join(e2e, rel)), { recursive: true }); fs.writeFileSync(path.join(e2e, rel), s); };
  put('元.json', caseJsonTextFromMd('| ID | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|---|\n| TC-001 | だれ: 店員。画面: 一覧(/a)。 | なし | なし | 1. 開く。 | 1. 出る。 |\n', '結合'));
  put('cases/結合/テストケースの場所.json', JSON.stringify({ 'テストケースの JSON': path.join(e2e, '元.json') }));
  put('案.json', JSON.stringify({ 工程: '結合', 戻ったとき: false, 実行しない行: [] }));
  put('work/.e2e/try-files/試し-結合-TC-001.e2e.js', '');
  put('work/.e2e/try-files/試し-控え/a.txt', '');
  const r = run(e2e, '結合', '案.json');
  fs.rmSync(e2e, { recursive: true, force: true });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  // 試しのフォルダが、形の違う案内の行に出ることを確かめる
  assert.match(r.stderr, /^案内: work\/\.e2e\/try-files\/試し-控え: 試しのファイルの形/m);
  // 拡張子が .js の試しのファイルが、形の違う案内の行に出ることを確かめる
  assert.match(r.stderr, /^案内: work\/\.e2e\/try-files\/試し-結合-TC-001\.e2e\.js: 試しのファイルの形/m);
});
