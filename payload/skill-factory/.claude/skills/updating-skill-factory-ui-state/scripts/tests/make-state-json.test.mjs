#!/usr/bin/env node
// 目的: make-state-json.mjs が、state.json のキーの値から、雛形のキーの並びと書き方の「state.json の中身」を一時フォルダに書き、2 回流して同じ中身になることと、キーの値を読めないときとキーが雛形と合わないときに終了コード 1、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-state-json.mjs と lib-state.mjs、../assets/state.json の雛形.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TEMPLATE_PATH, templateLayout } from '../lib-state.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-state-json.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-state-json-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const keys = templateLayout(fs.readFileSync(TEMPLATE_PATH, 'utf8')).keys;

test('雛形のキーの並びの state.json の中身を書き、2 回流して同じ中身になる', () => {
  // キーの値は、雛形と逆の並びで書く
  const values = Object.fromEntries([...keys].reverse().map((k) => [k, null]));
  Object.assign(values, { workName: 'ログの要約', stage: 1, figures: [], downloads: [] });
  fs.writeFileSync(path.join(tmp, 'state.json のキーの値.json'), JSON.stringify(values));
  assert.equal(run(tmp).status, 0);
  const out = path.join(tmp, 'state.json の中身.json');
  const first = fs.readFileSync(out, 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(first)), keys);
  assert.match(first, /^\{\n {2}"workName": "ログの要約",\n {2}"currentSkill": null,\n/);
  assert.equal(run(tmp).status, 0);
  assert.equal(fs.readFileSync(out, 'utf8'), first);
});

test('キーの値を読めないときと、キーが雛形と合わないときは 1、引数がないときは 2', () => {
  const other = fs.mkdtempSync(path.join(tmp, 'x-'));
  const r = run(other);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*state\.json のキーの値\.json を読めない/);
  fs.writeFileSync(path.join(other, 'state.json のキーの値.json'), JSON.stringify({ workName: 'x' }));
  const r2 = run(other);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /キーが、state\.json の雛形のキーと合わない\(値にないキー: currentSkill/);
  assert.equal(fs.existsSync(path.join(other, 'state.json の中身.json')), false);
  assert.equal(run().status, 2);
});
