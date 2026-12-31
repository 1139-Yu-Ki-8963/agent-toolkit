#!/usr/bin/env node
// 目的: make-sample.mjs が、同じ中身の見本を毎回書くことと、見本の settings.json が検査のスクリプトを呼ぶ登録を持つことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/make-sample.mjs、.tools の Ajv(ないときは飛ばす)
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');
const read = (d) => Object.fromEntries(['DESIGN.md', '値.json', '報告.txt', '.claude/settings.json', '.design-md-lint/runner.json', '.design-md-lint/stylelint.config.mjs'].map((f) => [f, fs.readFileSync(path.join(d, f), 'utf8')]));

test('2 回流した見本の中身が 1 字も違わない', { skip: AJV_SKIP }, (t) => {
  const a = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ms-'));
  const b = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ms-'));
  t.after(() => { fs.rmSync(a, { recursive: true, force: true }); fs.rmSync(b, { recursive: true, force: true }); });
  assert.equal(spawnSync(process.execPath, [SCRIPT, a]).status, 0);
  assert.equal(spawnSync(process.execPath, [SCRIPT, b]).status, 0);
  assert.deepEqual(read(a), read(b));
  assert.match(read(a)['.claude/settings.json'], /check-file\.mjs/);
});
