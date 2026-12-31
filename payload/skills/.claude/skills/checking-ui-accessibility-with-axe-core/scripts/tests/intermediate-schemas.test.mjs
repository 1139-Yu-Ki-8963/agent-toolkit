#!/usr/bin/env node
// 目的: 一時フォルダの JSON(inputs.json、raw.json、write-status.json)の形のファイルが、スクリプトが書く中身に合い、欄の抜けと決まった値の外の値を外れにするかを確かめる
// 引数: なし
// 読むもの: ../../references/ の 3 つの形のファイル、./raw-sample/raw-sample.json、../decide-inputs.mjs、../確かめる.mjs の形。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ref = (name) => path.join(here, '..', '..', 'references', name);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'intermediate-schemas-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const check = (schema, json) => {
  const p = path.join(tmp, `${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(p, JSON.stringify(json));
  return spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared', '確かめる.mjs'), '形', ref(schema), p], { encoding: 'utf8' });
};

test('decide-inputs.mjs が書いた inputs.json は形に合い、欄が抜けると外れになる', { skip: AJV_SKIP }, () => {
  const t = path.join(tmp, 'work');
  const r = spawnSync(process.execPath, [path.join(here, '..', 'decide-inputs.mjs'), '--url', 'http://localhost:3000/a', '--out', path.join(tmp, 'out'), '--tmp', t], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const inputs = JSON.parse(fs.readFileSync(path.join(t, 'inputs.json'), 'utf8'));
  assert.equal(check('検査の入力.schema.json', inputs).status, 0);
  delete inputs.出力先;
  const bad = check('検査の入力.schema.json', inputs);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /出力先/);
});

test('保存した生の結果の見本は形に合い、impact が決まった値の外のときは外れになる', { skip: AJV_SKIP }, () => {
  const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw-sample', 'raw-sample.json'), 'utf8'));
  assert.equal(check('axe-core の生の結果.schema.json', raw).status, 0);
  raw.screens[0].violations[0].nodes[0].target = [''];
  assert.equal(check('axe-core の生の結果.schema.json', raw).status, 1);
  raw.screens[0].violations[0].nodes[0].target = [['#frame', '#name']];
  assert.equal(check('axe-core の生の結果.schema.json', raw).status, 0);
  raw.screens[0].violations[0].impact = 'huge';
  assert.equal(check('axe-core の生の結果.schema.json', raw).status, 1);
});

test('書いた結果の記録は、状態が 3 つの値のどれかのときだけ形に合う', { skip: AJV_SKIP }, () => {
  const ok = { json: { path: '/a.json', status: '新しく書いた' }, html: { path: '/a.html', status: '変更なし' } };
  assert.equal(check('書いた結果の記録.schema.json', ok).status, 0);
  ok.html.status = '不明';
  assert.equal(check('書いた結果の記録.schema.json', ok).status, 1);
});
