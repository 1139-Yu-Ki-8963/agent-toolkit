#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 install-e2e-and-deps が、使う node のフォルダの偽の npm で、アプリの依存と npm ci と利用データの送信を止めるコマンドを順に実行し、リンクの形で node_modules をリンクにし、コマンドが落ちたときに終了コード 1 と理由の行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の e2eを動かす.mjs の行 install-e2e-and-deps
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'install-e2e-and-deps-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 受けた引数を log に 1 行で書き、引数が fail のときだけ 1 で終わる偽のコマンド
const fake = (bin, name, log) => {
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, name), `#!${process.execPath}\nrequire('fs').appendFileSync(${JSON.stringify(log)}, ${JSON.stringify(name)} + ' ' + process.argv.slice(2).join(' ') + '\\n');process.exit(process.argv.includes('fail') ? 1 : 0);\n`);
  fs.chmodSync(path.join(bin, name), 0o755);
};
let k = 0;
const setup = (plan) => {
  const base = path.join(tmp, `c${k++}`); const e2e = path.join(base, 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  const bin = path.join(base, 'node-bin'); const log = path.join(base, 'log.txt');
  fake(bin, 'npm', log); fake(bin, 'pip', log);
  const file = path.join(base, 'plan.json'); fs.writeFileSync(file, JSON.stringify(plan));
  return { base, e2e, bin, log, file };
};
const run = (s) => spawnSync(process.execPath, [script, table, 'install-e2e-and-deps', s.file, s.e2e, s.bin], { encoding: 'utf8' });

test('アプリの依存、npm ci、利用データの送信を止めるコマンドを順に実行する', { skip: process.platform === 'win32' }, () => {
  const s = setup({ 'アプリの依存の入れ方': 'pip install -r "../req s.txt"', 'e2e の入れ方': 'npm ci', 'リンク先の node_modules': 'なし', '消す node_modules': 'なし' });
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(s.log, 'utf8'), 'pip install -r ../req s.txt\nnpm ci --cache ./.npm-cache\nnpm run e2e -- telemetry disable\n');
});

test('リンクの形は node_modules をリンクにし、npm で e2e を入れない', { skip: process.platform === 'win32' }, () => {
  const s = setup({ 'アプリの依存の入れ方': '入れない', 'e2e の入れ方': 'リンク', 'リンク先の node_modules': '', '消す node_modules': 'なし' });
  const target = path.join(s.base, 'shared-nm'); fs.mkdirSync(target);
  fs.writeFileSync(s.file, JSON.stringify({ 'アプリの依存の入れ方': '入れない', 'e2e の入れ方': 'リンク', 'リンク先の node_modules': target, '消す node_modules': 'なし' }));
  assert.equal(run(s).status, 0);
  assert.equal(fs.realpathSync(path.join(s.e2e, 'node_modules')), fs.realpathSync(target));
  assert.equal(fs.readFileSync(s.log, 'utf8'), 'npm run e2e -- telemetry disable\n');
});

test('古いリンクは張り替え、npm の前に外し、リンクの先は残す', { skip: process.platform === 'win32' }, () => {
  const s = setup({});
  const old = path.join(s.base, 'old-nm'); fs.mkdirSync(path.join(old, 'keep'), { recursive: true });
  const next = path.join(s.base, 'new-nm'); fs.mkdirSync(next);
  const own = path.join(s.e2e, 'node_modules');
  fs.symlinkSync(old, own, 'junction');
  fs.writeFileSync(s.file, JSON.stringify({ 'アプリの依存の入れ方': '入れない', 'e2e の入れ方': 'リンク', 'リンク先の node_modules': next, '消す node_modules': 'なし' }));
  assert.equal(run(s).status, 0);
  assert.equal(fs.realpathSync(own), fs.realpathSync(next));
  fs.writeFileSync(s.file, JSON.stringify({ 'アプリの依存の入れ方': '入れない', 'e2e の入れ方': 'npm ci', 'リンク先の node_modules': 'なし', '消す node_modules': 'なし' }));
  assert.equal(run(s).status, 0);
  assert.equal(fs.existsSync(own), false);
  assert.ok(fs.existsSync(path.join(old, 'keep')));
});

test('実体の node_modules は、欄「消す node_modules」が同じパスのときだけ消してリンクにする', { skip: process.platform === 'win32' }, () => {
  const s = setup({});
  const own = path.join(s.e2e, 'node_modules'); fs.mkdirSync(path.join(own, 'keep'), { recursive: true });
  const next = path.join(s.base, 'nm'); fs.mkdirSync(next);
  const plan = { 'アプリの依存の入れ方': '入れない', 'e2e の入れ方': 'リンク', 'リンク先の node_modules': next, '消す node_modules': 'なし' };
  fs.writeFileSync(s.file, JSON.stringify(plan));
  assert.equal(run(s).status, 2);
  assert.ok(fs.existsSync(path.join(own, 'keep')), '聞いていないフォルダは、消さない');
  fs.writeFileSync(s.file, JSON.stringify({ ...plan, '消す node_modules': own }));
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.realpathSync(own), fs.realpathSync(next));
});

test('コマンドが落ちたときは 1、入れ方の値が違うときと引数の誤りは 2', { skip: process.platform === 'win32' }, () => {
  let s = setup({ 'アプリの依存の入れ方': 'pip fail', 'e2e の入れ方': '入れ済み' });
  let r = run(s);
  // 失敗した手順の名前と終了コードと、次にすることが出るのを確かめるため
  assert.equal(r.status, 1); assert.match(r.stderr, /^理由: pip fail の終了コードが 1 だった。$/m); assert.match(r.stderr, /^ユーザーが次にすること: /m);
  s = setup({ 'アプリの依存の入れ方': '入れない', 'e2e の入れ方': 'ほか' });
  assert.equal(run(s).status, 2);
  assert.equal(spawnSync(process.execPath, [script, table, 'install-e2e-and-deps']).status, 2);
});
