#!/usr/bin/env node
// 目的: references/一覧を書く.sql(step 8-1)が、突き合わせた結果から、指摘の一覧.json(調べ直しは調べ直しの結果.json)を SARIF 2.1.0 の形で最終の置き場に直接書き、書く前に共通の確かめと引用の確かめで確かめることと、確かめに合わないときは何も書かずに終了コード 1 で止まること、表示用の指摘の配列を一時フォルダに書くこと、呼び出しの誤りが終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の references/一覧を書く.sql、helper.mjs が流すスクリプト
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { world, round, finding, checkAndWrite, run, writeList, readJson } from './helper.mjs';

const worlds = [];
after(() => worlds.forEach((w) => w.cleanup()));
const mk = () => { const w = world('write-list-json'); worlds.push(w); return w; };
// 標準エラーの終わりが、理由と次にすることの 2 行かを見る(前に、外れの行があることがある)。
const TWO_LINES = /\n?理由: [^\n]+\nユーザーが次にすること: [^\n]+\n$/;

test('最初の突き合わせは、SARIF 2.1.0 の一覧を書き、結果が規則の番号、場所、指紋、番号を持ち、run の properties が突き合わせの入力を持つ', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w, { pairs: ['a.css', 'b.css'] });
  const out = checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]);
  assert.equal(out.status, 0, out.stderr);
  // 標準出力が、書いたファイルと件数の 1 行だけであることを確かめるため
  assert.match(out.stdout, /^書いた: .*指摘の一覧\.json\(1 件\)\n$/);
  const sarif = readJson(r.listFile);
  assert.equal(sarif.version, '2.1.0');
  const res = sarif.runs[0].results[0];
  assert.equal(res.ruleId, 'Colors-01');
  assert.equal(res.locations[0].physicalLocation.artifactLocation.uri, 'a.css');
  assert.equal(res.locations[0].physicalLocation.region.startLine, 3);
  // 指紋が、作り方の版と 16 進の 32 文字を持つことを確かめるため
  assert.match(res.partialFingerprints['fileQuote/v1'], /^fileQuote\/v1:[0-9a-f]{32}$/);
  const p = sarif.runs[0].properties;
  assert.equal(p.回, 1);
  assert.deepEqual(p.合格, ['b.css']);
  assert.deepEqual(sarif.runs[0].tool.driver.rules.map((x) => x.id), ['Colors-01']);
  const view = readJson(path.join(r.tmp, '一覧の指摘.json'));
  assert.equal(view[0].file, 'a.css');
  assert.equal(view[0].quote, 'x3: v3;');
  assert.equal(view[0].display, '新しく出た(書き換えていない行)');
});

test('画面を測った回は、画面ごとに開けた利用者の名前を 1 件ずつ持ち、測っていない回は欄を持たない。調べ直しの結果も同じ欄を持つ', { skip: AJV_SKIP }, () => {
  const w = mk();
  const row = (url, width, 利用者) => ({ url, number: 1, width, photo: 'p.png', 利用者, 権限のグループ: null, contrast: [], page_background: null, 要素の数: 0, 要素: [] });
  const measured = [row('/a', 1440, 'staff'), row('/a', 375, 'staff'), row('/b', 1440, 'admin')];
  const want = [{ 画面: '/a', 利用者: 'staff' }, { 画面: '/b', 利用者: 'admin' }];
  const usersIn = (f) => readJson(f).runs[0].properties.画面の利用者;
  const first = round(w);
  assert.equal(checkAndWrite(w, first, [finding(w, 'Colors-01', 3)]).status, 0);
  assert.equal(usersIn(first.listFile), undefined);
  const again = round(w, { recheck: true });
  fs.writeFileSync(path.join(again.tmp, '測った値.json'), JSON.stringify(measured));
  const out = checkAndWrite(w, again, [finding(w, 'Colors-01', 3)]);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(usersIn(path.join(w.results, '調べ直し-2', '調べ直しの結果.json')), want);
});

test('調べ直しは、調べ直しの結果.json を書き、回と前の回の一覧を持つ', { skip: AJV_SKIP }, () => {
  const w = mk();
  checkAndWrite(w, round(w), [finding(w, 'Colors-01', 3)]);
  const r2 = round(w, { recheck: true });
  assert.equal(checkAndWrite(w, r2, [finding(w, 'Colors-01', 3)]).status, 0);
  const p = readJson(path.join(w.results, '調べ直し-2', '調べ直しの結果.json')).runs[0].properties;
  assert.equal(p.回, 2);
  // Windows の区切り(\)のパスも、/ の区切りにそろえて比べるため。
  assert.equal(p.前の回の一覧, path.join(w.results, '指摘の一覧.json').split(path.sep).join('/'));
});

test('指摘が 0 件なら、results が空の配列の一覧を書く', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  assert.equal(checkAndWrite(w, r, []).status, 0);
  assert.deepEqual(readJson(r.listFile).runs[0].results, []);
});

test('推し量ったファイルの画面の指摘は、行が引用と合わなくても書け、引用のない画面の指摘も書ける', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w, { urls: ['http://localhost:3000/'] });
  const screen = { width: [375], photo: ['p.png'], selector: '.b', url: 'http://localhost:3000/', file_guessed: true, checked_by: ['measure'] };
  const out = checkAndWrite(w, r, [finding(w, 'Colors-01', 3, { ...screen, line: 9 }), finding(w, 'Colors-02', 5, { ...screen, file_guessed: false, selector: '.c', quote: '', fix_before: '', line: 0, file: '' })]);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(readJson(r.listFile).runs[0].results.length, 2);
});

test('引用がそのファイルのその行にない一覧は、書かずに、終了コード 1 と外れの行と標準エラーの 2 行で止まる', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  assert.equal(checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]).status, 0);
  fs.rmSync(r.listFile);
  const compared = readJson(path.join(r.tmp, '突き合わせた結果.json'));
  compared.results[0].locations[0].physicalLocation.region.snippet.text = 'ない引用;';
  fs.writeFileSync(path.join(r.tmp, '突き合わせた結果.json'), JSON.stringify(compared));
  const x = writeList(r.tmp);
  assert.equal(x.status, 1);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(x.stderr, /に引用がない。直し方: 行の番号か引用を直す/);
  assert.match(x.stderr, TWO_LINES);
  assert.equal(fs.existsSync(r.listFile), false);
});

test('形に合わない一覧(必須の欄がない)は、終了コード 1 で止まり、欄の場所を標準エラーに出す', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]);
  fs.rmSync(r.listFile);
  const compared = readJson(path.join(r.tmp, '突き合わせた結果.json'));
  delete compared.results[0].properties.number;
  fs.writeFileSync(path.join(r.tmp, '突き合わせた結果.json'), JSON.stringify(compared));
  const x = writeList(r.tmp);
  assert.equal(x.status, 1);
  // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
  assert.match(x.stderr, /\/results\/0\/properties\/number: 必須の欄がない/);
});

test('一時フォルダのファイルが読めないときと引数がないときは、終了コード 2 と標準エラーの 2 行', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  assert.equal(writeList(r.tmp).status, 2);
  const x = run('../../共通/scripts/shared/書き出す.mjs', '../references/一覧を書く.sql');
  assert.equal(x.status, 2);
  assert.match(x.stderr, TWO_LINES);
});

test('直さない記録が壊れているときは、一覧だけを書いて、終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]);
  fs.rmSync(r.listFile);
  fs.rmSync(path.join(r.tmp, '一覧の指摘.json'));
  fs.mkdirSync(path.join(w.proj, 'ui-check-results'), { recursive: true });
  fs.writeFileSync(path.join(w.proj, 'ui-check-results', '直さないと決めた箇所の一覧.json'), '[');
  const x = writeList(r.tmp);
  assert.equal(x.status, 1);
  assert.equal(x.stdout, '');
  assert.match(x.stderr, TWO_LINES);
  assert.ok(fs.existsSync(r.listFile));
  assert.equal(fs.existsSync(path.join(r.tmp, '一覧の指摘.json')), false);
});

test('指摘の一覧が書けないときは 1、一覧の指摘.json が書けないときは 2', { skip: AJV_SKIP }, () => {
  const w = mk();
  const r = round(w);
  checkAndWrite(w, r, [finding(w, 'Colors-01', 3)]);
  const view = path.join(r.tmp, '一覧の指摘.json');
  fs.rmSync(view);
  fs.mkdirSync(view);
  const second = writeList(r.tmp);
  assert.equal(second.status, 2, second.stderr);
  assert.match(second.stderr, /一覧の指摘\.json を書けない\(EISDIR\)。\nユーザーが次にすること: 一時ファイルを置くフォルダ/);
  fs.rmSync(r.listFile);
  fs.mkdirSync(r.listFile);
  const first = writeList(r.tmp);
  assert.equal(first.status, 1, first.stderr);
  assert.match(first.stderr, /指摘の一覧\.json を書けない\(EISDIR\)。/);
});
