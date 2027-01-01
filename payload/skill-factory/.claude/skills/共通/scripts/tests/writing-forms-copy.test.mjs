#!/usr/bin/env node
// 目的: 画面のファイルの書き方の設定の JSON(assets/画面のファイルの書き方.json)が、reporting-repository-design-inventory の assets/画面のファイルの書き方.json と 1 字も違わない写しであることを確かめる。相手のスキルのフォルダ(同じ親のフォルダの下)がないときは、比べを飛ばす
// 引数: なし(node --test で実行する)
// 読むもの: このスキルと、同じ親のフォルダの下にある reporting-repository-design-inventory の assets/画面のファイルの書き方.json
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const REL = path.join('assets', '画面のファイルの書き方.json');
// スキルの前の置き場にないファイルは、共通/ にまとまった物を読む。飛ばすのは、相手のスキルがないときだけ
const at = (skill) => { const p = path.join(skill, REL); return fs.existsSync(p) ? p : path.join(path.dirname(SKILL), '共通', REL); };
const other = path.join(path.dirname(SKILL), 'reporting-repository-design-inventory');
const theirs = at(other);

test('assets/画面のファイルの書き方.json は、reporting-repository-design-inventory の写しと同じ', { skip: !fs.existsSync(other) && 'reporting-repository-design-inventory のフォルダがない' }, () => {
  assert.ok(fs.readFileSync(at(SKILL)).equals(fs.readFileSync(theirs)));
});
