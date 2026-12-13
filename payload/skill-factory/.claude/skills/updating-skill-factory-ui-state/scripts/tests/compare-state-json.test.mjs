#!/usr/bin/env node
// 目的: compare-state-json.mjs が、出力先に state.json がないときに終了コード 0 と書く一覧 1 件、中身が違うときに 4 と書く一覧 1 件と欄「上書き」、中身が同じときに 3 と書く一覧 0 件と「変更なし」を出し、どの場合も出力先の state.json を変えないことと、state.json の中身を読めないときに 1、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の compare-state-json.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'compare-state-json.mjs');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'compare-state-json-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const tmp = path.join(root, 'tmp');
const out = path.join(root, 'out', 'ui');
const staged = path.join(tmp, 'state.json の中身.json');
const target = path.join(out, 'state.json');
fs.mkdirSync(tmp, { recursive: true });
fs.writeFileSync(staged, '{\n  "workName": "ログの要約"\n}\n');

test('出力先に state.json がないときは 0 で、書く一覧が 1 件', () => {
  const r = run(tmp, out);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o['書き換えの有無'], '書く');
  assert.deepEqual(o['書く一覧'], [{ 書くパス: target, 一時フォルダの中のパス: staged }]);
  assert.deepEqual(o['上書き'], []);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, '書く一覧.json'), 'utf8')), o);
  assert.equal(fs.existsSync(target), false);
});

test('中身が違うときは 4 で欄「上書き」にパスを出し、末尾の改行だけ違うときも 4、同じときは 3 で書く一覧が 0 件', () => {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(target, '{\n  "workName": "前の作業"\n}\n');
  const r = run(tmp, out);
  assert.equal(r.status, 4);
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o['上書き'], [target]);
  assert.equal(o['書く一覧'].length, 1);
  assert.equal(fs.readFileSync(target, 'utf8'), '{\n  "workName": "前の作業"\n}\n');
  fs.writeFileSync(target, '{\n  "workName": "ログの要約"\n}');
  assert.equal(run(tmp, out).status, 4);
  fs.writeFileSync(target, '{\n  "workName": "ログの要約"\n}\n');
  const r3 = run(tmp, out);
  assert.equal(r3.status, 3);
  const o3 = JSON.parse(r3.stdout);
  assert.equal(o3['書き換えの有無'], '変更なし');
  assert.deepEqual(o3['書く一覧'], []);
  assert.deepEqual(o3['変更なし'], [target]);
});

test('state.json の中身を読めないときは 1、引数が足りないときは 2', () => {
  const empty = fs.mkdtempSync(path.join(root, 'e-'));
  const r = run(empty, out);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*state\.json の中身\.json を読めない。\nユーザーが次にすること: /);
  assert.equal(run(tmp).status, 2);
});
