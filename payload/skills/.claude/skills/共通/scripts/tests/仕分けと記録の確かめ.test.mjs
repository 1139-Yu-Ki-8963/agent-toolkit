#!/usr/bin/env node
// 目的: shared/まとめ.sql/仕分け.sql と shared/まとめ.sql/記録.sql が、引数の誤りを終了コード 2、読めない JSON と形の外れを終了コード 1 にし、validateSort と validateRecordFile が外れの文字列の配列を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の shared/まとめ.sql/仕分け.sql と shared/まとめ.sql/記録.sql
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
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import { validateRecord } from '../../../共通/scripts/test-cases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.join(here, '..', 'shared');
const validateSort = (obj) => judgeSync({ rules: path.join(shared, 'まとめ.sql/仕分け.sql'), inputs: { 元: { 中身: obj } } }).出す物.行;
const validateRecordFile = (obj) => validateRecord(obj, 'ファイル');
const cli = (kind, file) => spawnSync(process.execPath, [path.join(shared, '書き出す.mjs'), `shared/まとめ.sql/${kind}.sql`, ...(kind === '記録' ? ['単位:=ファイル'] : []), ...(file ? [`元=${file}`] : [])], { encoding: 'utf8' });
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-sort-record-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = cli;
const write = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return p; };

test('引数が足りないときは、終了コード 2 を返す', () => {
  assert.equal(run('記録').status, 2);
  assert.equal(run('仕分け').status, 2);
});

test('JSON として読めないファイルは、終了コード 1 を返す', () => {
  const r = run('記録', write('壊れた.json', '{ これは JSON ではない'));
  assert.equal(r.status, 1);
  // JSON として読めないことが理由に出るのを確かめるため
  assert.match(r.stderr, /JSON として読めない/);
});

test('欄を持たない JSON は、外れの文字列を返し、終了コード 1 を返す', () => {
  assert.ok(validateSort({}).length > 0);
  assert.ok(validateRecordFile({}).length > 0);
  for (const kind of ['仕分け', '記録']) {
    const r = run(kind, write(`${kind}-空.json`, '{}'));
    assert.equal(r.status, 1, kind);
    assert.notEqual(r.stderr.trim(), '', kind);
  }
});
