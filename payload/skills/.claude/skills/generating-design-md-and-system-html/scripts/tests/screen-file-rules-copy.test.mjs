#!/usr/bin/env node
// 目的: 画面のファイルの書き方の一覧(../共通/assets/画面のファイルの書き方.json)が、reporting-repository-design-inventory の ../共通/assets/画面のファイルの書き方.json と 1 字も違わない写しであることを確かめる。相手のスキルのフォルダ(同じ親のフォルダの下)がないときは、比べを飛ばす
// 引数: なし(node --test で実行する)
// 読むもの: このスキルと、同じ親のフォルダの下にある reporting-repository-design-inventory の ../共通/assets/画面のファイルの書き方.json
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import スキル from '../../../共通/scripts/スキル.js';

const SKILL = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const REL = path.join('assets', '画面のファイルの書き方.json');
const theirs = スキル.part(path.join(path.dirname(SKILL), 'reporting-repository-design-inventory', REL));

test('../共通/assets/画面のファイルの書き方.json は、reporting-repository-design-inventory の写しと同じ', { skip: !fs.existsSync(theirs) && 'reporting-repository-design-inventory のフォルダがない' }, () => {
  assert.ok(fs.readFileSync(スキル.part(path.join(SKILL, REL))).equals(fs.readFileSync(theirs)));
});
