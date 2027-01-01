#!/usr/bin/env node
// 目的: compare-figure.mjs が、出力先に図のファイルがないときに終了コード 0 と書く一覧 1 件、中身が違うときに 4 と書く一覧 1 件と欄「上書き」、中身が同じときに 3 と書く一覧 0 件と「変更なし」を出し、どの場合も出力先の図のファイルを変えないことと、SVG の中身を読めないときに 1、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の compare-figure.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'compare-figure.mjs');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'compare-figure-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const tmp = path.join(root, 'tmp');
const out = path.join(root, 'out', 'ui', 'figures');
const staged = path.join(tmp, 'SVG の中身.svg');
const target = path.join(out, '8-1-判定の結果の図.svg');
fs.mkdirSync(tmp, { recursive: true });
fs.writeFileSync(path.join(tmp, '図の描き方.json'), JSON.stringify({ 図のファイルの名前: '8-1-判定の結果の図.svg' }));
fs.writeFileSync(staged, '<svg>新</svg>\n');

test('出力先に図のファイルがないときは 0 で、書く一覧が 1 件', () => {
  const r = run(tmp, out);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o['書き換えの有無'], '書く');
  assert.deepEqual(o['書く一覧'], [{ 書くパス: target, 一時フォルダの中のパス: staged }]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, '書く一覧.json'), 'utf8')), o);
  assert.equal(fs.existsSync(target), false);
});

test('中身が違うときは 4 で欄「上書き」にパスを出し、同じときは 3 で書く一覧が 0 件', () => {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(target, '<svg>前</svg>\n');
  const r = run(tmp, out);
  assert.equal(r.status, 4);
  assert.deepEqual(JSON.parse(r.stdout)['上書き'], [target]);
  assert.equal(fs.readFileSync(target, 'utf8'), '<svg>前</svg>\n');
  fs.writeFileSync(target, '<svg>新</svg>\n');
  const r3 = run(tmp, out);
  assert.equal(r3.status, 3);
  const o3 = JSON.parse(r3.stdout);
  assert.equal(o3['書き換えの有無'], '変更なし');
  assert.deepEqual(o3['書く一覧'], []);
  assert.deepEqual(o3['変更なし'], [target]);
});

test('SVG の中身を読めないときは 1、引数が足りないときは 2', () => {
  const empty = fs.mkdtempSync(path.join(root, 'e-'));
  const r = run(empty, out);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  assert.equal(run(tmp).status, 2);
});
