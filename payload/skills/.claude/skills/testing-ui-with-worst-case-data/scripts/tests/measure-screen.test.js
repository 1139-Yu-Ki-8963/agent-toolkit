#!/usr/bin/env node
// 目的: measure-screen.js が、作る範囲が短いときの道、呼び出しの誤り、点検の道が違うときの中止、DB の道の測るテストの失敗の見分け(合わせずに止まる失敗、failure.json がないときの合わせる、調べるテストが通らないときの合わせる)、項目にしない見出しを確かめられないときの中止を、決めた終了コードと JSON と中止の 2 行で返すかと、コマンドの文字の分け方を確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../measure-screen.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { splitCommand, failureLine, blocked } = require('../measure-screen.js');

const SCRIPT = path.join(__dirname, '..', 'measure-screen.js');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'measure-screen-test-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
const dir = () => { const d = path.join(root, 'w' + (n++)); fs.mkdirSync(d); return d; };
const put = (d, name, v) => fs.writeFileSync(path.join(d, name), typeof v === 'string' ? v : JSON.stringify(v));
const run = (args, cwd) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd: cwd || root });
const stopLines = (err, reason) => { assert.match(err, new RegExp('^理由: ' + reason, 'm')); assert.match(err, /^ユーザーが次にすること: .+/m); };
// DB の道の測るテストの代わりに、決めた文を出して決めた終了コードで終わる node のスクリプトを置く。
function fakeTest(d, name, out, code) {
  const f = path.join(d, name);
  fs.writeFileSync(f, 'process.stdout.write(' + JSON.stringify(out) + ');process.exit(' + code + ');\n');
  return 'WORST_CASE_OUT="' + d.split(path.sep).join('/') + '" node ' + f.split(path.sep).join('/');
}
function dbTmp(measureOut, measureCode, probeOut, probeCode) {
  const d = dir();
  put(d, 'confirmed-input.json', { '作る範囲': 'すべての流れ', '点検の道': 'DB' });
  put(d, 'db-run.json', { cwd: d, measure: fakeTest(d, 'measure.js', measureOut, measureCode), probe: fakeTest(d, 'probe.js', probeOut || '', probeCode || 0), normalRow: 'node x', photos: 'node x' });
  return d;
}

test('作る範囲が「点検用のデータと切り替えだけ」のときは、測らずに「作る範囲の外」を返す', () => {
  const d = dir();
  put(d, 'confirmed-input.json', { '作る範囲': '点検用のデータと切り替えだけ', '点検の道': 'ブラウザ側' });
  const r = run(['--tmp', d, '--from', 'start']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { result: '作る範囲の外' });
});

test('呼び出しの誤りと、点検の道が 3 つのどれでもないときは、終了コード 2 と中止の 2 行', () => {
  const a = run(['--tmp', root]);
  assert.equal(a.status, 2); stopLines(a.stderr, 'measure-screen.js の呼び出しの形が違う');
  const d = dir();
  put(d, 'confirmed-input.json', { '作る範囲': 'すべての流れ', '点検の道': '紙' });
  const b = run(['--tmp', d, '--from', 'start']);
  assert.equal(b.status, 2); stopLines(b.stderr, '確定した入力の点検の道が');
});

test('DB の道で、測るテストが頭が WC の行の残りで失敗したときは、合わせずに中止する', () => {
  const d = dbTmp('  Error: 頭が WC の行が 2 行残っている\n', 1);
  const r = run(['--tmp', d, '--from', 'start']);
  assert.equal(r.status, 2); stopLines(r.stderr, '測るテストが失敗した\\(頭が WC の行が 2 行残っている\\)');
});

test('DB の道で、測るテストが failure.json を書かずに失敗したときは、失敗の 1 行目を持つ「合わせる」を返す', () => {
  const d = dbTmp('x\n    Error: 行が出ない\n', 1);
  const r = run(['--tmp', d, '--from', 'start']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { result: '合わせる', failure: '行が出ない' });
});

test('DB の道で、failure.json があり、調べるテストが通らないときは、測るテストの失敗の 1 行目で「合わせる」を返す', () => {
  const d = dbTmp('Error: 点検用のデータの画面が描かれない\n', 1, 'Error: 調べられない\n', 1);
  put(d, 'failure.json', { tag: 'not-shown', detail: {} });
  const r = run(['--tmp', d, '--from', 'start']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { result: '合わせる', failure: '点検用のデータの画面が描かれない' });
});

test('項目にしない見出しを確かめるスクリプトが読めずに止まったときは、終了コード 2 と中止の 2 行', () => {
  const d = dir();
  const r = run(['--tmp', d, '--from', 'headings'], d);
  assert.equal(r.status, 2); stopLines(r.stderr, '項目にしない見出しを確かめられない');
});

test('コマンドの文字を、頭の環境変数と、コマンドと引数に分け、失敗の 1 行目は「Error: 」の行から取る', () => {
  assert.deepEqual(splitCommand('A="1" B="x y" npm run e2e -- run --config c.ts f.ts'), { env: { A: '1', B: 'x y' }, argv: ['npm', 'run', 'e2e', '--', 'run', '--config', 'c.ts', 'f.ts'] });
  assert.equal(failureLine({ out: 'a\n  Error: 何か\n', err: '', code: 1 }), '何か');
  assert.equal(failureLine({ out: '', err: '\n止まった\n', code: 1 }), '止まった');
  assert.equal(blocked({ out: 'Error: 入れる前とあとで件数が違う', err: '', code: 1 }), true);
  assert.equal(blocked({ out: 'Error: 行が出ない', err: 'listen EPERM', code: 1 }), true);
  assert.equal(blocked({ out: 'Error: 行が出ない', err: '', code: 1 }), false);
});

test('合わせたあとの測り直しが、項目にない見出しで落ちたときは、調べるテストが通れば「見出し」、通らなければ「合わせる」の道へ進む', () => {
  const { headingRoute } = require('../measure-screen.js');
  const mk = (probeCode) => { const d = dbTmp('', 0, probeCode === 0 ? '' : 'Error: 調べられない\n', probeCode); return JSON.parse(fs.readFileSync(path.join(d, 'db-run.json'), 'utf8')); };
  const tell = (line) => ({ result: '合わせる', failure: line });
  assert.deepEqual(headingRoute(mk(0), '見出しが項目にない', ['操作'], tell), { result: '見出し', failure: '見出しが項目にない', headings: ['操作'] });
  assert.deepEqual(headingRoute(mk(1), '見出しが項目にない', ['操作'], tell), { result: '合わせる', failure: '見出しが項目にない' });
});

test('DB の道で、測るテストが画面を開けずに失敗したときも、failure.json の tag が not-opened でなくなり、調べて合わせる道になる', () => {
  const d = dbTmp('  Error: 画面を開けない\n', 1);
  const r = run(['--tmp', d, '--from', 'start']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { result: '合わせる', failure: '画面を開けない' });
});
