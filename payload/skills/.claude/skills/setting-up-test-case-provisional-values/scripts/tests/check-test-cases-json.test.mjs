#!/usr/bin/env node
// 目的: check-test-cases-json.js が、引数の誤りを終了コード 2、読めない JSON と形の外れを終了コード 1 にし、validate が外れの文字列の配列を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-test-cases-json.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-test-cases-json.js');
const { validate } = createRequire(import.meta.url)(script);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-test-cases-json-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const write = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return p; };

test('引数がないときは、終了コード 2 を返す', () => {
  assert.equal(run().status, 2);
});

test('JSON として読めないファイルは、終了コード 1 を返す', () => {
  const r = run(write('壊れた.json', '{ これは JSON ではない'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /JSON として読めない/);
});

test('欄を持たない JSON は、外れの文字列を返し、終了コード 1 を返す', () => {
  assert.ok(validate({}).length > 0);
  assert.ok(validate(null).length > 0);
  const r = run(write('空.json', '{}'));
  assert.equal(r.status, 1);
  assert.notEqual(r.stderr.trim(), '');
});
