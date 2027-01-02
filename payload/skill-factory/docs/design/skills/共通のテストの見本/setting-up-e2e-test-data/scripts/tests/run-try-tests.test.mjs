#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 run-try-tests が、試しのファイルを書いて偽の npm を実行し、伏せた report.json を出すことと、report.json がないときと試しのファイルの中身がないときと引数の誤りで止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の e2eを動かす.mjs の行 run-try-tests と read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-try-tests-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 偽の npm は、受けた引数を work/logs/npm-args.txt に書き、環境変数 FAKE_REPORT が 1 のときだけ report.json を書く
const fakeNpm = path.join(tmp, 'fake-npm.mjs');
fs.writeFileSync(fakeNpm, "import fs from 'node:fs';fs.mkdirSync('work/logs',{recursive:true});fs.writeFileSync('work/logs/npm-args.txt',process.argv.slice(2).join(' '));if(process.env.FAKE_REPORT==='1'){fs.mkdirSync('work/results/try',{recursive:true});fs.writeFileSync('work/results/try/report.json',JSON.stringify({run:{results:[{titlePath:['試し 結合-TC-001'],status:'failed',selected:true}]}}));}console.log('e2e の出力の最後の行');process.exit(1);\n");
const run = (env, ...a) => spawnSync(process.execPath, [script, table, 'run-try-tests', ...a], { encoding: 'utf8', env: { ...process.env, SETTING_UP_E2E_NPM_CLI: fakeNpm, ...env } });
const setup = (name) => {
  const e2e = path.join(tmp, name, 'e2e');
  fs.mkdirSync(e2e, { recursive: true });
  const json = path.join(tmp, name, '行ごとの種類と扱いの決定.json');
  fs.writeFileSync(json, JSON.stringify({ 行: [
    { ID: 'TC-001', 種類: '一致', アプリの実際: 'なし', 試しを書く: true, 試しのファイルの中身: "import { test } from '../../lib/fixtures.ts';\n" },
    { ID: 'TC-002', 種類: '値を決めていない', アプリの実際: 'なし', 試しを書く: false },
  ] }));
  return { e2e, json };
};

test('--from は、試しを書く行のファイルを書き、e2e を実行して、伏せた report.json を出す', () => {
  const { e2e, json } = setup('a');
  const r = run({ FAKE_REPORT: '1' }, e2e, '結合', '--from', json);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(e2e, 'cases', '結合', '試し-TC-001.e2e.ts'), 'utf8'), "import { test } from '../../lib/fixtures.ts';\n");
  assert.equal(fs.existsSync(path.join(e2e, 'cases', '結合', '試し-TC-002.e2e.ts')), false);
  assert.equal(fs.readFileSync(path.join(e2e, 'work', 'logs', 'npm-args.txt'), 'utf8'), 'run e2e -- run --tag try --output work/results/try lib/ cases/結合/');
  // 出力に、試しのテストの題名が出ることを確かめるため
  assert.match(r.stdout, /試し 結合-TC-001/);
});

test('--last-failed は、書かずに、落ちたテストだけを実行する', () => {
  const { e2e } = setup('b');
  const r = run({ FAKE_REPORT: '1' }, e2e, '結合', '--last-failed');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(path.join(e2e, 'cases')), false);
  assert.match(fs.readFileSync(path.join(e2e, 'work', 'logs', 'npm-args.txt'), 'utf8'), / --tag try --output work\/results\/try --last-failed lib\/ cases\/結合\/$/);
});

test('report.json がないときは、終了コード 1 と理由の 2 行で止まる', () => {
  const { e2e, json } = setup('c');
  const r = run({ FAKE_REPORT: '0' }, e2e, '結合', '--from', json);
  assert.equal(r.status, 1);
  // 理由の行が、試しの結果がないことと e2e の出力の最後の行を出すことを確かめるため
  assert.match(r.stderr, /^理由: 試しのテストの結果 work\/results\/try\/report.json がない\(e2e の出力の最後の行\)$/m);
  // ユーザーが次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
});

test('試しを書く行が中身を持たないときと、引数の誤りは、終了コード 2 で止まる', () => {
  const { e2e, json } = setup('d');
  fs.writeFileSync(json, JSON.stringify({ 行: [{ ID: 'TC-001', 種類: '一致', 試しを書く: true }] }));
  const r = run({ FAKE_REPORT: '1' }, e2e, '結合', '--from', json);
  assert.equal(r.status, 2);
  // エラーに、対象の ID が出ることを確かめるため
  assert.match(r.stderr, /TC-001/);
  assert.equal(run({}, e2e, '結合').status, 2);
});

test('試しを書く行が 0 本のときは、try-files を空で作り、タグ prep の準備の確かめを同じ出力先で実行する', () => {
  const { e2e, json } = setup('zero');
  fs.writeFileSync(json, JSON.stringify({ 行: [{ ID: 'TC-002', 種類: '値を決めていない', アプリの実際: 'なし', 試しを書く: false }] }));
  const r = run({ FAKE_REPORT: '1' }, e2e, '結合', '--from', json);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(e2e, 'work', 'logs', 'npm-args.txt'), 'utf8'), 'run e2e -- run --tag prep --output work/results/try lib/ cases/結合/');
  assert.deepEqual(fs.readdirSync(path.join(e2e, 'work', '.e2e', 'try-files')), []);
  assert.equal(fs.existsSync(path.join(e2e, 'cases', '結合')), false);
});
