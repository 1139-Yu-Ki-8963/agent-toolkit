#!/usr/bin/env node
// 目的: 決まり/前の回の確かめ.sql が、前の回の JSON がないとき「なし」を出し、あって形が合うときそのパスを出し、形が合わないとき終了コード 1 と理由を出すことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/前の回の確かめ.sql、../shared/書き出す.mjs、受注の見本/シナリオ-結合.json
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
const script = path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs');
const sample = path.join(here, '受注の見本', 'シナリオ-結合.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-prev-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (dir, stage) => spawnSync(process.execPath, [script, '決まり/前の回の確かめ.sql', '--確かめ', '元=../references/シナリオの JSON の形.schema.json:決まり/形だけ.sql', '元=' + path.join(dir, `シナリオ-${stage}.json`)], { encoding: 'utf8' });

test('前の回の JSON がないとき、「なし」を出す', { skip: AJV_SKIP }, () => {
  const r = run(tmp, '結合');
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim(), 'なし');
});
test('形が合う前の回の JSON があるとき、そのパスを出し、形が合わないとき終了コード 1 で理由を出す', { skip: AJV_SKIP }, () => {
  const file = path.join(tmp, 'シナリオ-結合.json');
  fs.copyFileSync(sample, file);
  assert.equal(run(tmp, '結合').stdout.trim(), file);
  fs.writeFileSync(file, '{"工程": "結合"}');
  const r = run(tmp, '結合');
  assert.equal(r.status, 1);
  assert.ok(r.stderr.startsWith('理由: 前の回の JSON') && r.stderr.includes('ユーザーが次にすること:'));
});
test('引数の誤りは終了コード 2 を返す', { skip: AJV_SKIP }, () => {
  assert.equal(run(tmp, '単体').status, 2);
});
