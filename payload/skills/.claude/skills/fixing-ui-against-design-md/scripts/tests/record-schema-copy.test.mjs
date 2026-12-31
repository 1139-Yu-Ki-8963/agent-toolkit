#!/usr/bin/env node
// 目的: 画面の記録のスキルと受け渡す JSON の形のファイル(共通/references/ の 記録の依頼、記録の前の記録、記録の結果 の .schema.json)が、recording-screen-changes の references/ の 依頼、前の記録、結果 の .schema.json と 1 字も違わない写しであることを確かめる。相手のスキルのフォルダ(同じ親のフォルダの下)がないときは、比べを飛ばす
// 引数: なし(node --test で実行する)
// 読むもの: 同じ親のフォルダの下にある 共通/references/ の 3 つと、recording-screen-changes の references/ の 3 つの形のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const theirs = path.join(path.dirname(SKILL), 'recording-screen-changes', 'references');

for (const [ours, name] of [['記録の依頼', '依頼'], ['記録の前の記録', '前の記録'], ['記録の結果', '結果']]) {
  test(`共通/references/${ours}.schema.json は、recording-screen-changes の ${name}.schema.json の写しと同じ`, { skip: !fs.existsSync(theirs) && 'recording-screen-changes のフォルダがない' }, () => {
    assert.ok(fs.readFileSync(path.join(path.dirname(SKILL), '共通', 'references', `${ours}.schema.json`)).equals(fs.readFileSync(path.join(theirs, `${name}.schema.json`))));
  });
}
