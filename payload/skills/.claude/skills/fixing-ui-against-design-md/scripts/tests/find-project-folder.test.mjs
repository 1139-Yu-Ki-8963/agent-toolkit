#!/usr/bin/env node
// 目的: 決まり/e2eを動かす.json の行 find-project-folder が、依頼の文面の値、SARIF の指摘の一覧の run の properties「プロジェクトのフォルダ」の値、.git を持つ親のフォルダ、作業フォルダの順にプロジェクトのフォルダを決め、相対パスを作業フォルダから決め、直さないと決めた箇所の一覧のパスを出し、ないフォルダは 1、呼び出しの誤りは 2 で、1 と 2 で「理由: 」「ユーザーが次にすること: 」の 2 行を出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/e2eを動かす.json の行 find-project-folder
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-project-folder-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const slash = (p) => p.split(path.sep).join('/');
// 例(my-app): .git を持つ repo の下に frontend と作業フォルダ work があり、結果のフォルダ results に 指摘の一覧.json(SARIF)がある。place は、run の properties「プロジェクトのフォルダ」の値(null のときは run の properties にその値がない)
const make = (place) => {
  const root = fs.mkdtempSync(path.join(tmp, 'case-'));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'frontend'));
  fs.mkdirSync(path.join(repo, 'work'));
  const results = path.join(root, 'results');
  fs.mkdirSync(results);
  if (place !== null) fs.writeFileSync(path.join(results, '指摘の一覧.json'), JSON.stringify({ version: '2.1.0', runs: [{ properties: { プロジェクトのフォルダ: place === '' ? undefined : place } }] }));
  return { root, repo, results };
};
const run = (cwd, ...args) => spawnSync(process.execPath, [script, 'find-project-folder', ...args], { encoding: 'utf8', cwd });
const out = (r) => JSON.parse(r.stdout);
// 止まるときの 2 行が、理由、次にすることの順に続くことを見る
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);

test('依頼の文面の相対パスは、作業フォルダからの絶対パスにする', () => {
  const c = make(null);
  const r = run(path.join(c.repo, 'work'), c.results, '../frontend');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out(r), { プロジェクトのフォルダ: slash(path.join(c.repo, 'frontend')), 直さないと決めた箇所の一覧のパス: `${slash(path.join(c.repo, 'frontend'))}/ui-check-results/直さないと決めた箇所の一覧.json`, 画面のパスの一覧: [] });
});

test('依頼の文面にないときは、SARIF の run の properties「プロジェクトのフォルダ」の値を、.git より先に使う', () => {
  const c = make('PLACE');
  fs.writeFileSync(path.join(c.results, '指摘の一覧.json'), fs.readFileSync(path.join(c.results, '指摘の一覧.json'), 'utf8').replace('PLACE', path.join(c.repo, 'frontend')));
  const r = run(path.join(c.repo, 'work'), c.results);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(r).プロジェクトのフォルダ, slash(path.join(c.repo, 'frontend')));
});

test('run の properties に値がないか、SARIF として読めない一覧は、値を使わない', () => {
  const c = make('');
  assert.equal(out(run(path.join(c.repo, 'work'), c.results)).プロジェクトのフォルダ, slash(c.repo));
  fs.writeFileSync(path.join(c.results, '指摘の一覧.json'), '{');
  assert.equal(out(run(path.join(c.repo, 'work'), c.results)).プロジェクトのフォルダ, slash(c.repo));
});

test('行もないときは、作業フォルダから親へたどって最初に .git を持つフォルダにする', () => {
  const c = make(null);
  const r = run(path.join(c.repo, 'work'), c.results);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(r).プロジェクトのフォルダ, slash(c.repo));
});

test('.git もないときは、作業フォルダにする', () => {
  const c = make(null);
  const r = run(c.results, c.results);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out(r).プロジェクトのフォルダ, slash(c.results));
});

test('ないプロジェクトのフォルダは 1 で、2 行を出す', () => {
  const c = make(null);
  const r = run(c.repo, c.results, 'none');
  assert.equal(r.status, 1);
  // 理由が、決められないフォルダのパスを持つことを見る
  assert.match(r.stderr, /^理由: プロジェクトのフォルダ .+none を決められない。$/m);
  twoLines(r);
});

test('引数がないか 3 つ以上は 2 で、2 行を出す', () => {
  for (const a of [[], ['a', 'b', 'c']]) {
    const r = run(tmp, ...a);
    assert.equal(r.status, 2);
    twoLines(r);
  }
});

test('SARIF の「画面」の / で始まる値が画面のパスの一覧になり、--screen があればその値になる(依頼の文面にフォルダがあるときも読む)', () => {
  const c = make(null);
  fs.writeFileSync(path.join(c.results, '指摘の一覧.json'), JSON.stringify({ version: '2.1.0', runs: [{ properties: { 画面: ['/login', 'http://localhost:3000/x', '/orders'] } }] }));
  const work = path.join(c.repo, 'work');
  assert.deepEqual(out(run(work, c.results)).画面のパスの一覧, ['/login', '/orders']);
  assert.deepEqual(out(run(work, c.results, '../frontend')).画面のパスの一覧, ['/login', '/orders']);
  assert.deepEqual(out(run(work, c.results, '--screen', '/a', '--screen', '/b')).画面のパスの一覧, ['/a', '/b']);
  assert.equal(run(work, c.results, '--screen').status, 2);
});
