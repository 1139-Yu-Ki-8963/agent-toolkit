#!/usr/bin/env node
// 目的: 決まり/元の書き換え.sql が、元の JSON のハッシュが記録と同じなら 0、変わったら 1、引数の誤りなら 2 を返すことを確かめる。check-written.mjs が、2 つのフォルダの中身が同じなら 0、違うかないファイルがあれば 1、引数の誤りなら 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 決まり/元の書き換え.sql と shared/確かめる.mjs、このテストの 1 つ上の 決まり/書いた中身.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const bin = (n) => path.join(here, '..', n);
const run = (n, ...a) => spawnSync(process.execPath, [bin(n), ...a], { encoding: 'utf8' });
const judge = (...a) => run('../../共通/scripts/shared/確かめる.mjs', bin('決まり/元の書き換え.sql'), ...a);
const written = (d, o) => run('../../共通/scripts/shared/確かめる.mjs', bin('決まり/書いた中身.sql'), ...(d === undefined ? [] : [`中身:=${d}`, `先:=${o}`]));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-kept-and-written-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (rel, text) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };

test('check-original-unchanged: ハッシュが同じなら 0、変わったら 1、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  const j = w('orig/t.json', '{"a":1}\n');
  w('t1/元のハッシュ.json', `${JSON.stringify({ '版': '1', '元のハッシュ': crypto.createHash('sha256').update(fs.readFileSync(j)).digest('hex') })}\n`);
  assert.equal(judge(`元:=${j}`, `一時:=${path.join(tmp, 't1')}`).status, 0);
  fs.writeFileSync(j, '{"a":2}\n');
  const r = judge(`元:=${j}`, `一時:=${path.join(tmp, 't1')}`);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /step 3-2 のあとに変わった/);
  assert.equal(judge(`元:=${j}`, `一時:=${path.join(tmp, 'ない')}`).status, 1);
  w('t2/元のハッシュ.json', '{"版":"1","元のハッシュ":"x"}\n');
  assert.equal(judge(`元:=${j}`, `一時:=${path.join(tmp, 't2')}`).status, 1, '形に外れる元のハッシュは 1');
  assert.equal(judge().status, 2);
});

test('check-written: 同じ中身なら 0、違うかないファイルがあれば 1、引数の誤りは 2', () => {
  w('a/x.json', '1'); w('a/sub/y.json', '2'); w('o/x.json', '1'); w('o/sub/y.json', '2');
  assert.equal(written(path.join(tmp, 'a'), path.join(tmp, 'o')).status, 0);
  w('o/sub/y.json', '3');
  const r = written(path.join(tmp, 'a'), path.join(tmp, 'o'));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /sub\/y\.json/);
  fs.rmSync(path.join(tmp, 'o/x.json'));
  assert.equal(written(path.join(tmp, 'a'), path.join(tmp, 'o')).status, 1);
  assert.equal(written(path.join(tmp, 'ない'), path.join(tmp, 'o')).status, 2);
  assert.equal(written().status, 2);
});
