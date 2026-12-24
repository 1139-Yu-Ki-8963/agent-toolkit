#!/usr/bin/env node
// 目的: form-errors.mjs の formErrors が、形に合う値で空の配列を、欄の抜けと決まった欄の外の欄と空の値で外れの行を返し、このスキルの形のファイルがどれも閉じた形として読めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の form-errors.mjs と check-shape.mjs、references/ の形のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { checkSchemaShape } from '../check-shape.mjs';
import { formErrors } from '../form-errors.mjs';

const refs = new URL('../../references/', import.meta.url);

test('合う値は 0 件、欄の抜け、外の欄、空の値は外れの行になる', { skip: AJV_SKIP }, () => {
  const good = { 工程: '結合', 節: [] };
  assert.deepEqual(formErrors('記録', good), []);
  assert.match(formErrors('記録', { 工程: '結合' }).join('\n'), /節: 必須の欄がない/);
  assert.match(formErrors('記録', { ...good, 余分: 'x' }).join('\n'), /余分: 形にない欄がある/);
  assert.match(formErrors('記録', { ...good, 工程: '' }).join('\n'), /工程: 値が/);
});

test('このスキルの形のファイルは、どれも閉じた形で、必須の欄と空でない文字列を持つ', { skip: AJV_SKIP }, () => {
  const files = fs.readdirSync(refs).filter((f) => f.endsWith('.schema.json'));
  assert.ok(files.length > 1);
  for (const f of files) assert.deepEqual(checkSchemaShape(JSON.parse(fs.readFileSync(new URL(encodeURIComponent(f), refs), 'utf8'))), [], f);
});
