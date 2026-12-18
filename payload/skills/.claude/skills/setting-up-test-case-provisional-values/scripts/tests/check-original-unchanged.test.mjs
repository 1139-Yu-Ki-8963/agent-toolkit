#!/usr/bin/env node
// 目的: check-original-unchanged.mjs が、元の JSON のハッシュが記録と同じなら 0、変わったら 1、引数の誤りなら 2 を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-original-unchanged.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-original-unchanged-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (rel, text) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };

test('check-original-unchanged: ハッシュが同じなら 0、変わったら 1、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  const j = w('orig/t.json', '{"a":1}\n');
  w('t1/元のハッシュ.json', `${JSON.stringify({ '版': '1', '元のハッシュ': crypto.createHash('sha256').update(fs.readFileSync(j)).digest('hex') })}\n`);
  assert.equal(run('check-original-unchanged.mjs', j, path.join(tmp, 't1')).status, 0);
  fs.writeFileSync(j, '{"a":2}\n');
  const r = run('check-original-unchanged.mjs', j, path.join(tmp, 't1'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
  assert.equal(run('check-original-unchanged.mjs', j, path.join(tmp, 'ない')).status, 1);
  w('t2/元のハッシュ.json', '{"版":"1","元のハッシュ":"x"}\n');
  assert.equal(run('check-original-unchanged.mjs', j, path.join(tmp, 't2')).status, 1, '形に外れる元のハッシュは 1');
  assert.equal(run('check-original-unchanged.mjs').status, 2);
});
