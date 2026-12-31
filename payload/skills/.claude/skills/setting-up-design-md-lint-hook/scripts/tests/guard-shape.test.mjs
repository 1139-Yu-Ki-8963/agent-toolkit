#!/usr/bin/env node
// 目的: 共通の確かめ(shared/確かめる.mjs の runShape)が、このスキルの形のファイルで、形に合う JSON を通し、外れた JSON と読めない形のファイルで外れの行を返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../共通/scripts/shared/確かめる.mjs、references/ の形のファイル、.tools の Ajv(ないときはテストを飛ばす)
// 書くもの: $TMPDIR の下の一時フォルダ(終わりに消す)
// 終了コード: 0 は全件合格、1 は不合格あり
import '../../../共通/scripts/tests/テストの準備.js';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runShape } from '../../../共通/scripts/shared/確かめる.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const REF = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'references');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'gs-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const guard = (name, data) => { const file = path.join(D, 'x.json'); fs.writeFileSync(file, JSON.stringify(data)); return runShape(path.join(REF, `${name}.schema.json`), file).lines; };

test('形に合う登録結果は、外れの行を持たない', { skip: AJV_SKIP }, () => {
  assert.deepEqual(guard('登録結果', { 変更: true, パス: '.claude/settings.json' }), []);
});

test('欄が抜けた登録結果と、型の違う登録結果は、外れの行を持つ', { skip: AJV_SKIP }, () => {
  assert.ok(guard('登録結果', { 変更: true }).length > 0);
  assert.ok(guard('登録結果', { 変更: 'はい', パス: 'x' }).length > 0);
});

test('形のファイルがない名前は、読めない旨の行を返す', () => {
  const lines = guard('存在しない形', {});
  assert.match(lines[0], /形のファイル .*references\/存在しない形\.schema\.json を読めない/);
});
