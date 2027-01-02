#!/usr/bin/env node
// 目的: write-test-data-plan.mjs が、ないときに書き、同じときに書かず、前からあり中身が違うときに終了コード 4 で書かず、--yes とこの実行で書いたファイルでは書き、読めない下書きで中止することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-test-data-plan.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', '書き出す.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-test-data-plan-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const rules = ['決まり/まとめ.sql/write-test-data-plan.sql', '--確かめ', '下書き=../references/テストデータの計画.schema.json:../references/まとめ.sql/準備の3つのJSON.sql'];
const run = (draft, dir, step, list, yes) => spawnSync(process.execPath, [script, ...rules, ...(draft ? [`下書き=${draft}`, `フォルダ:=${dir}`, `工程:=${step}`, `控え:=${list}`] : []), ...(yes ? ['yes:=1'] : [])], { encoding: 'utf8' });

// 決まった形のテストデータの計画(架空のアプリ「注文の店」)。番号で、行のデータを変える
const plan = (n = 1) => ({
  工程: '結合',
  行: [
    { ID: 'TC-001', 作るデータ: `受付前の注文 ${n} 件`, 作るとき: 'テストの前', 消すとき: 'テストのあと', 消し方: '名前の頭がテストの ID の注文を、order_items、orders の順に消す', 読むデータ: '注文の状態を DB から読む', fixture: 'pendingOrder' },
    { ID: 'TC-002', 作るデータ: 'なし', 作るとき: 'なし', 消すとき: 'なし', 消し方: 'なし', 読むデータ: 'なし', fixture: 'なし' },
  ],
  作らない理由: [{ ID: 'TC-002', 理由: '入力の欄の表示だけを確かめる。' }],
  fixtureごとの作るデータ: [{ fixture: 'pendingOrder', 作るデータ: '状態が「受付前」の注文を作る。' }],
  決めた経緯: ['作る手段は、アプリの API を選んだ。'],
  アプリが書く表: ['orders', 'order_items'],
});
const put = (p, obj) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj)); return p; };
const planPath = (e2e) => path.join(e2e, 'cases/結合/テストデータの計画.json');

test('ないときは書き、同じときは書かず、この実行で書いたファイルは聞かずに書き直す', () => {
  const e2e = path.join(tmp, 'a', 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  const draft = path.join(tmp, 'a', '計画.json'); const list = path.join(tmp, 'a', 'list.json');
  put(draft, plan(1));
  let r = run(draft, e2e, '結合', list);
  // 書いた計画のパスが出ることを確かめるため
  assert.equal(r.status, 0); assert.match(r.stdout, /書いた: cases\/結合\/テストデータの計画.json/);
  assert.equal(JSON.parse(fs.readFileSync(planPath(e2e), 'utf8')).行[0].作るデータ, '受付前の注文 1 件');
  r = run(draft, e2e, '結合', list);
  // 2 回目は「同じ」の行が出ることを確かめるため
  assert.equal(r.status, 0); assert.match(r.stdout, /同じ: /);
  put(draft, plan(2));
  r = run(draft, e2e, '結合', list);
  assert.equal(r.status, 0, 'この実行で書いたファイルは聞かない');
  assert.equal(JSON.parse(fs.readFileSync(planPath(e2e), 'utf8')).行[0].作るデータ, '受付前の注文 2 件');
});

test('前からあり中身が違うときは 4 で書かず、--yes で書く', () => {
  const e2e = path.join(tmp, 'b', 'e2e');
  put(planPath(e2e), plan(1));
  const draft = path.join(tmp, 'b', '計画.json'); const list = path.join(tmp, 'b', 'list.json');
  put(draft, plan(3));
  let r = run(draft, e2e, '結合', list);
  // 上書きする計画のパスが出ることを確かめるため
  assert.equal(r.status, 4); assert.match(r.stdout, /上書き: cases\/結合\/テストデータの計画.json/);
  assert.equal(JSON.parse(fs.readFileSync(planPath(e2e), 'utf8')).行[0].作るデータ, '受付前の注文 1 件');
  r = run(draft, e2e, '結合', list, '--yes');
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(fs.readFileSync(planPath(e2e), 'utf8')).行[0].作るデータ, '受付前の注文 3 件');
});

test('欄の抜け、空の値、決まった値の外の値、決まった欄の外の欄は 2 で書かず、直す箇所を出す', () => {
  const e2e = path.join(tmp, 'c', 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  const list = path.join(tmp, 'c', 'list.json');
  const bad = plan();
  delete bad.行[0].fixture;
  bad.行[1].消し方 = '';
  bad.工程 = '設計';
  bad.余り = 1;
  const draft = put(path.join(tmp, 'c', '計画.json'), bad);
  const r = run(draft, e2e, '結合', list);
  assert.equal(r.status, 2);
  // fixture の欄の抜けのエラーが出ることを確かめるため
  assert.match(r.stderr, /fixture: 必須の欄がない/);
  // 消し方が空の値だというエラーが出ることを確かめるため
  assert.match(r.stderr, /消し方: 値が空/);
  // 工程が決まった値の外だというエラーが出ることを確かめるため
  assert.match(r.stderr, /工程: 値が .* のどれでもない/);
  // 余りの欄のエラーが出ることを確かめるため
  assert.match(r.stderr, /余り: 形にない欄がある/);
  assert.equal(fs.existsSync(planPath(e2e)), false);
});

test('下書きを読めないときと、JSON でない下書きと、引数の誤りは 2 で、理由の行を出す', () => {
  let r = run(path.join(tmp, 'ない.json'), tmp, '結合', path.join(tmp, 'l.json'));
  // 理由と次にすることの 2 行が出ることを確かめるため
  assert.equal(r.status, 2); assert.match(r.stderr, /^理由: /m); assert.match(r.stderr, /^ユーザーが次にすること: /m);
  r = run(put(path.join(tmp, 'd', '計画.json'), '# 計画\n'), tmp, '結合', path.join(tmp, 'l.json'));
  // JSON として読めないというエラーが出ることを確かめるため
  assert.equal(r.status, 2); assert.match(r.stderr, /JSON として読めない/);
  assert.equal(run().status, 2);
});
