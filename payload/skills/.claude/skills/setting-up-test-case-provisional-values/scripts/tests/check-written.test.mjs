#!/usr/bin/env node
// 目的: check-written.mjs が、2 つのフォルダの中身が同じなら 0、違うかないファイルがあれば 1、引数の誤りなら 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-written.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const bin = (n) => path.join(here, '..', n);
const run = (n, ...a) => spawnSync(process.execPath, [bin(n), ...a], { encoding: 'utf8' });
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (rel, text) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };

test('check-written: 同じ中身なら 0、違うかないファイルがあれば 1、引数の誤りは 2', () => {
  w('a/x.json', '1'); w('a/sub/y.json', '2'); w('o/x.json', '1'); w('o/sub/y.json', '2');
  assert.equal(run('check-written.mjs', path.join(tmp, 'a'), path.join(tmp, 'o')).status, 0);
  w('o/sub/y.json', '3');
  const r = run('check-written.mjs', path.join(tmp, 'a'), path.join(tmp, 'o'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: .*sub\/y\.json/);
  fs.rmSync(path.join(tmp, 'o/x.json'));
  assert.equal(run('check-written.mjs', path.join(tmp, 'a'), path.join(tmp, 'o')).status, 1);
  assert.equal(run('check-written.mjs', path.join(tmp, 'ない'), path.join(tmp, 'o')).status, 2);
  assert.equal(run('check-written.mjs').status, 2);
});
