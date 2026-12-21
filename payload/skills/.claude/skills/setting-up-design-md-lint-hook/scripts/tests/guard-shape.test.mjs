#!/usr/bin/env node
// 目的: guard-shape.mjs が、形に合う JSON で空の配列を、外れた JSON と読めない形のファイルで外れの行を返し、guardOrExit が外れで終了コード 1 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/guard-shape.mjs、references/ の形のファイル、.tools の Ajv(ないときはテストを飛ばす)
// 書くもの: なし
// 終了コード: 0 は全件合格、1 は不合格あり
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { guard } from '../guard-shape.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const MODULE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'guard-shape.mjs');

test('形に合う登録結果は、外れの行を持たない', { skip: AJV_SKIP }, () => {
  assert.deepEqual(guard('登録結果', { 変更: true, パス: '.claude/settings.json' }), []);
});

test('欄が抜けた登録結果と、型の違う登録結果は、外れの行を持つ', { skip: AJV_SKIP }, () => {
  assert.ok(guard('登録結果', { 変更: true }).length > 0);
  assert.ok(guard('登録結果', { 変更: 'はい', パス: 'x' }).length > 0);
});

test('形のファイルがない名前は、読めない旨の行を返す', () => {
  const lines = guard('存在しない形', {});
  assert.match(lines[0], /形のファイル references\/存在しない形\.schema\.json を読めない/);
});

test('guardOrExit は、外れのとき終了コード 1 で、理由とユーザーが次にすることを標準エラーに出す', { skip: AJV_SKIP }, () => {
  const code = `import { guardOrExit } from ${JSON.stringify(MODULE)}; guardOrExit('登録結果', { 変更: true }, '出力');`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: /);
  assert.match(r.stderr, /ユーザーが次にすること: /);
});
