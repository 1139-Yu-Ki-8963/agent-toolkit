#!/usr/bin/env node
// 目的: list-start-urls.mjs が、元の md の行ごとの始まりの画面の URL と、URL のない行の理由(API だけの行、仮-番号、括弧のない画面、外部の URL がない)を出し、元の md を書き換えないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の list-start-urls.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'list-start-urls.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-start-urls-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
const HEAD = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const row = (id, pre, prep = '値', steps = '1. 押す。') => `| ${id} | 対象 | 観点 | こと | 技法 | ${pre} | なし | ${prep} | ${steps} | 1. 出る。 |  |  |  |  |  |`;
// 例 1(予約と確定)の行。RS-02 は括弧の中に読点の添えの語を持ち、RS-09 の手順はパスワードになりうる字を持つ。
const ROWS = [
  row('RS-01', 'だれ: 店員。画面: 予約の一覧(/reservations?status=open)。データ: 予約が 1 件ある。'),
  row('RS-02', 'だれ: 店員。画面: 予約の詳細(/reservations/:id、仮-1)。データ: 予約が 1 件ある。'),
  row('RS-03', 'だれ: 店員。画面: なし(API だけ)。データ: 予約が 1 件ある。'),
  row('RS-04', 'だれ: 店員。画面: 予約の確認(仮-2)。データ: 予約が 1 件ある。'),
  row('RS-05', 'だれ: 店員。画面: 予約の確認。データ: 予約が 1 件ある。'),
  row('RS-06', 'だれ: 店員。画面: なし(外部: 決済の画面)。データ: 予約が 1 件ある。', '決済URL: https://pay.example.com/checkout。'),
  row('RS-07', 'だれ: 店員。画面: なし(外部: 決済の画面)。データ: 予約が 1 件ある。'),
  row('RS-08', 'だれ: 店員。データ: 予約が 1 件ある。'),
  row('RS-09', 'だれ: 店員。画面: 予約の確認(確認の画面)。データ: 予約が 1 件ある。', '値', '1. 「Zq7#kd92」を入れる。'),
];
// e2e のフォルダと、その外の元の md と、場所のファイルを作る。
const make = (rows = ROWS, place = true) => {
  const e2e = fs.mkdtempSync(path.join(tmp, 'e2e-'));
  fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });
  const md = path.join(`${e2e}-docs`, 'テストケース-結合.md');
  fs.mkdirSync(path.dirname(md), { recursive: true });
  fs.writeFileSync(md, `# 結合のテストケース\n\n- テストベース: 設計書.md\n\n${HEAD}\n${rows.join('\n')}\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n`);
  if (place) fs.writeFileSync(path.join(e2e, 'cases', '結合', 'テストケースの場所.txt'), `${md}\n`);
  return { e2e, md };
};

test('行ごとに、始まりの URL か、URL のない理由を、元の md の行の順に出し、元の md を書き換えない', () => {
  const { e2e, md } = make();
  const before = fs.readFileSync(md, 'utf8');
  const r = run(e2e, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), [
    'RS-01: /reservations?status=open',
    'RS-02: /reservations/:id',
    'RS-03: なし(API だけの行)',
    'RS-04: なし(テストケースが画面の URL を決めていない(仮-2))',
    'RS-05: なし(テストケースが画面の URL を決めていない(括弧のない画面))',
    'RS-06: https://pay.example.com/checkout',
    'RS-07: なし(テストケースが画面の URL を決めていない(外部の URL がない))',
    'RS-08: なし(API だけの行)',
    'RS-09: なし(テストケースが画面の URL を決めていない(括弧の中が URL でない))',
  ]);
  assert.ok(!r.stdout.includes('Zq7#kd92'));
  assert.equal(fs.readFileSync(md, 'utf8'), before);
});

test('「なし(外部: …)」の行は、手順の「」の中の URL も始まりの URL にする', () => {
  const { e2e } = make([row('RS-10', 'だれ: 店員。画面: なし(外部: 決済の画面)。データ: 予約が 1 件ある。', '値', '1. 「https://pay.example.com/start」を開く。')]);
  const r = run(e2e, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'RS-10: https://pay.example.com/start\n');
});

test('場所のファイルがないときと、列「前提条件」がないときと、引数の誤りは、終了コード 2 で直し方を出す', () => {
  const noPlace = run(make(ROWS, false).e2e, '結合');
  assert.equal(noPlace.status, 2);
  assert.match(noPlace.stderr, /テストケースの場所\.txt を読めない。直し方: /);
  // 中止の表示に写す 2 行を、誤りの 1 行を括弧に入れ、<工程> を引数の工程で埋めて出す。
  assert.match(noPlace.stderr, /^理由: 始まりの URL を並べるスクリプトの呼び出しが誤っているか、場所のファイルか元の md を読めない\(.*テストケースの場所\.txt を読めない\)。$/m);
  assert.match(noPlace.stderr, /^ユーザーが次にすること: 場所のファイル `cases\/結合\/テストケースの場所\.txt` と、その 1 行目が指す元の md があるかを確かめてから、もう一度依頼する。$/m);
  const { e2e, md } = make();
  fs.writeFileSync(md, fs.readFileSync(md, 'utf8').replace('| 前提条件 |', '| 条件 |'));
  const noCol = run(e2e, '結合');
  assert.equal(noCol.status, 2);
  assert.match(noCol.stderr, /列「ID」か「前提条件」がない。直し方: /);
  assert.equal(run(e2e).status, 2);
  // 工程が名前の形でない引数の誤りは、<工程> を埋めずに 2 行を出す。
  const badArg = run(e2e, '../結合');
  assert.equal(badArg.status, 2);
  assert.match(badArg.stderr, /^理由: .*\(呼び出しの誤り: 引数が <工程> の 1 つでない\)。$/m);
  assert.match(badArg.stderr, /^ユーザーが次にすること: 場所のファイル `cases\/<工程>\/テストケースの場所\.txt` と/m);
});

// 準備情報の 画面.facts の行「公開パスの頭」を、e2e のフォルダの info/準備情報.json に書く。
const writeHead = (e2e, value) => {
  fs.mkdirSync(path.join(e2e, 'info'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'info', '準備情報.json'), JSON.stringify({ categories: { 画面: { facts: [{ id: 'path-head', name: '公開パスの頭', value }] } } }));
};

test('公開パスの頭が「なし」でないときは、/ で始まり頭で始まらない URL に頭を付け、頭で始まる URL と origin 付きの URL はそのままにする', () => {
  const { e2e } = make([
    row('RS-01', 'だれ: 店員。画面: 注文の一覧(/orders?page=2)。データ: 注文が 1 件ある。'),
    row('RS-02', 'だれ: 店員。画面: 注文の詳細(/shop/orders/:id)。データ: 注文が 1 件ある。'),
    row('RS-03', 'だれ: 店員。画面: 注文の一覧(https://app.example.com/orders)。データ: 注文が 1 件ある。'),
    row('RS-04', 'だれ: 店員。画面: なし(外部: 決済の画面)。データ: 注文が 1 件ある。', '値', '1. 「/pay/start」を開く。'),
  ]);
  writeHead(e2e, '/shop');
  const r = run(e2e, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'RS-01: /shop/orders?page=2\nRS-02: /shop/orders/:id\nRS-03: https://app.example.com/orders\nRS-04: /shop/pay/start\n');
});

test('公開パスの頭が「なし」のときと、準備情報.json がないときと、JSON でないときは、URL をそのまま出す', () => {
  const rows = [row('RS-01', 'だれ: 店員。画面: 注文の一覧(/orders?page=2)。データ: 注文が 1 件ある。')];
  const none = make(rows).e2e;
  assert.equal(run(none, '結合').stdout, 'RS-01: /orders?page=2\n');
  writeHead(none, 'なし');
  assert.equal(run(none, '結合').stdout, 'RS-01: /orders?page=2\n');
  fs.writeFileSync(path.join(none, 'info', '準備情報.json'), '{');
  assert.equal(run(none, '結合').stdout, 'RS-01: /orders?page=2\n');
});
