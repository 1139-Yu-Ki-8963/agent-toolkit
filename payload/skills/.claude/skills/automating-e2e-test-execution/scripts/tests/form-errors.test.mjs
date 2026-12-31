#!/usr/bin/env node
// 目的: 共有の 確かめる.mjs の形の確かめが、形に合う値で空の配列を、欄の抜けと決まった欄の外の欄と空の値で外れの行を返し、このスキルの形のファイルがどれも閉じた形として読めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の shared/確かめる.mjs、references/ の形のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { checkSchemaShape, runShape } from '../../../共通/scripts/shared/確かめる.mjs';

const refs = new URL('../../references/', import.meta.url);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'form-errors-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 値を一時のファイルに書き、形のファイルで確かめて、外れの行を返す
const formErrors = (name, data) => {
  const file = path.join(tmp, '値.json');
  fs.writeFileSync(file, JSON.stringify(data));
  const { code, lines } = runShape(fileURLToPath(new URL(`${encodeURIComponent(name)}.schema.json`, refs)), file);
  return code === 0 ? [] : lines;
};

test('合う値は 0 件、欄の抜け、外の欄、空の値は外れの行になる', { skip: AJV_SKIP }, () => {
  const good = { 工程: '結合', 節: [] };
  assert.deepEqual(formErrors('記録', good), []);
  assert.match(formErrors('記録', { 工程: '結合' }).join('\n'), /節: 必須の欄がない/);
  assert.match(formErrors('記録', { ...good, 余分: 'x' }).join('\n'), /余分: 形にない欄がある/);
  assert.match(formErrors('記録', { ...good, 工程: '' }).join('\n'), /工程: 値が/);
});

test('このスキルの形のファイルは、どれも閉じた形で、必須の欄と空でない文字列を持つ', () => {
  const files = fs.readdirSync(refs).filter((f) => f.endsWith('.schema.json'));
  assert.ok(files.length > 1);
  for (const f of files) assert.deepEqual(checkSchemaShape(JSON.parse(fs.readFileSync(new URL(encodeURIComponent(f), refs), 'utf8'))), [], f);
});
