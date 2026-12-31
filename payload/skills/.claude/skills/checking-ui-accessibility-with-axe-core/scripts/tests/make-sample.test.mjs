#!/usr/bin/env node
// 目的: make-sample.mjs が、ブラウザなしで見本の JSON と HTML を書き、2 回作った中身が同じで、スキルの samples/ の見本と同じで、JSON が形のファイルに合うかを確かめる
// 引数: なし
// 読むもの: ../make-sample.mjs、../確かめる.mjs の形、../../samples/アクセシビリティの検査結果.html、../../references/アクセシビリティの検査結果.schema.json。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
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
const script = path.join(here, '..', 'make-sample.mjs');
const NAME = 'アクセシビリティの検査結果';

test('見本は、2 回作った中身が同じで、samples/ の HTML と同じで、JSON が形のファイルに合う', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const a = path.join(tmp, 'a');
    const b = path.join(tmp, 'b');
    assert.equal(spawnSync(process.execPath, [script, a], { encoding: 'utf8' }).status, 0);
    assert.equal(spawnSync(process.execPath, [script, b], { encoding: 'utf8' }).status, 0);
    for (const ext of ['json', 'html']) assert.equal(fs.readFileSync(path.join(a, `${NAME}.${ext}`), 'utf8'), fs.readFileSync(path.join(b, `${NAME}.${ext}`), 'utf8'));
    assert.equal(fs.readFileSync(path.join(a, `${NAME}.html`), 'utf8'), fs.readFileSync(path.join(here, '..', '..', 'samples', `${NAME}.html`), 'utf8'));
    const c = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared', '確かめる.mjs'), '形', path.join(here, '..', '..', 'references', `${NAME}.schema.json`), path.join(a, `${NAME}.json`)], { encoding: 'utf8' });
    assert.equal(c.status, 0, c.stderr);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数がないときは、終了コード 2 と「理由: 」で止まる', () => {
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ユーザーが次にすること: /);
});
