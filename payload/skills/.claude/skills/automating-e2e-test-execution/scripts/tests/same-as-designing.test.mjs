#!/usr/bin/env node
// 目的: このスキルの scripts/render-html.js と scripts/check-test-cases-json.js が、designing-black-box-test-cases の同じ名前のファイルと 1 字も違わないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 2 つ上の scripts/render-html.js と check-test-cases-json.js と、隣のフォルダの designing-black-box-test-cases の scripts の同じ名前のファイル。このスキルと designing-black-box-test-cases の references/テストケースの JSON の形.schema.json と references/テストケースの JSON の形.つながり.json
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mine = path.join(here, '..');
const other = path.join(here, '..', '..', '..', 'designing-black-box-test-cases', 'scripts');
// 隣のフォルダに写しの元があるときだけ比べるのは、スキルを 1 つだけ入れた環境でもテストを動かすため。
for (const name of ['render-html.js', 'check-test-cases-json.js']) {
  test(`${name} は、designing-black-box-test-cases の ${name} と 1 字も違わない`, { skip: !fs.existsSync(path.join(other, name)) && '隣のフォルダに designing-black-box-test-cases がない' }, () => {
    assert.ok(fs.readFileSync(path.join(mine, name)).equals(fs.readFileSync(path.join(other, name))), `${name} の中身が違う。designing-black-box-test-cases のファイルを、このスキルの scripts/ に写し直す`);
  });
}

// 規約集 skill-writing-rule の規則「形のファイルと、確かめの道具」: 同じ JSON を読み書きするスキルは、同じ中身の形のファイルとつながりの一覧を持つ
for (const rel of ['references/テストケースの JSON の形.schema.json', 'references/テストケースの JSON の形.つながり.json']) {
  test(`${rel} は、designing-black-box-test-cases の ${rel} と 1 字も違わない`, { skip: !fs.existsSync(path.join(mine, '..', '..', 'designing-black-box-test-cases', rel)) && '隣のフォルダに designing-black-box-test-cases がない' }, () => {
    assert.ok(fs.readFileSync(path.join(mine, '..', rel)).equals(fs.readFileSync(path.join(mine, '..', '..', 'designing-black-box-test-cases', rel))), `${rel} の中身が違う`);
  });
}
