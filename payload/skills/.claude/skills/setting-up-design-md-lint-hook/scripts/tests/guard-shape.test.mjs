#!/usr/bin/env node
// 目的: guard-shape.mjs が、形に合う JSON で空の配列を、外れた JSON と読めない形のファイルで外れの行を返し、guardOrExit が外れで終了コード 1 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/guard-shape.mjs、references/ の形のファイル、.tools の Ajv(ないときはテストを飛ばす)
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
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

test('writeJson は形に合う JSON を書き、外れのときは終了コード 1 で終わる。readJson は渡した終了コードで終わる', { skip: AJV_SKIP }, (t) => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'gs-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const file = path.join(d, 'x.json');
  const run = (body) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { readJson, writeJson } from ${JSON.stringify(MODULE)}; const file = ${JSON.stringify(file)}; ${body}`], { encoding: 'utf8' });
  assert.equal(run("writeJson('登録結果', file, { 変更: true, パス: 'a' }); if (!readJson('登録結果', file).変更) process.exit(9);").status, 0);
  assert.equal(run("writeJson('登録結果', file, { 変更: true });").status, 1);
  fs.writeFileSync(file, '{ 壊れた');
  assert.equal(run("readJson('登録結果', file, 2);").status, 2);
});
