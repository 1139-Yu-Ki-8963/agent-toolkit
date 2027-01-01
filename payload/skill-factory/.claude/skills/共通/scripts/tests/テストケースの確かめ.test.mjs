#!/usr/bin/env node
// 目的: shared/まとめ.sql/テストケース.sql が、引数の誤りを終了コード 2、読めない JSON と形の外れを終了コード 1 にし、validate が外れの文字列の配列を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の shared/まとめ.sql/テストケース.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { validate, check: run } = createRequire(import.meta.url)('./テストケースの確かめ.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'test-cases-rules-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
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
