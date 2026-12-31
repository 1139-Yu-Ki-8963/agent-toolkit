#!/usr/bin/env node
// 目的: このスキルの scripts の、表/same-as-designing.json に名前を書いたファイルが、designing-black-box-test-cases の同じ名前のファイルと 1 字も違わないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ./表/same-as-designing.json、このテストの 2 つ上の scripts の、そこに名前を書いたファイルと、隣のフォルダの designing-black-box-test-cases の scripts の同じ名前のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import スキル from '../../../共通/scripts/スキル.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const mine = path.join(here, '..');
const other = path.join(here, '..', '..', '..', 'designing-black-box-test-cases', 'scripts');
// 共通/ にまとまった物は、本番と同じ引き方で、どちらのスキルからも同じ中身になることを比べる
const at = (d, n) => スキル.part(path.join(d, n));
// 隣のフォルダに写しの元があるときだけ比べるのは、スキルを 1 つだけ入れた環境でもテストを動かすため。
for (const name of JSON.parse(fs.readFileSync(new URL('./表/same-as-designing.json', import.meta.url), 'utf8'))) {
  test(`${name} は、designing-black-box-test-cases の ${name} と 1 字も違わない`, { skip: !fs.existsSync(at(other, name)) && '隣のフォルダに designing-black-box-test-cases がない' }, () => {
    assert.ok(fs.readFileSync(at(mine, name)).equals(fs.readFileSync(at(other, name))), `${name} の中身が違う。designing-black-box-test-cases のファイルを、このスキルの scripts/ に写し直す`);
  });
}

// 規約集 skill-writing-rule の規則「形のファイルと、確かめの道具」: 同じ JSON を読み書きするスキルは、同じ中身の形のファイルとつながりの一覧を持つ
for (const rel of ['references/テストケースの JSON の形.schema.json', 'references/テストケースの JSON の形.つながり.json']) {
  test(`${rel} は、designing-black-box-test-cases の ${rel} と 1 字も違わない`, { skip: !fs.existsSync(at(path.join(mine, '..', '..', 'designing-black-box-test-cases'), rel)) && '隣のフォルダに designing-black-box-test-cases がない' }, () => {
    assert.ok(fs.readFileSync(at(path.join(mine, '..'), rel)).equals(fs.readFileSync(at(path.join(mine, '..', '..', 'designing-black-box-test-cases'), rel))), `${rel} の中身が違う`);
  });
}
