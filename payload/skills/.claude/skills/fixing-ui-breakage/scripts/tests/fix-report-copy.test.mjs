#!/usr/bin/env node
// 目的: scripts/fix-report.mjs が、もう一方の直しのスキルの同じ名前のファイルと 1 字も違わないことを確かめる。相手のスキルのフォルダ(同じ親のフォルダの下)がないときは、比べを飛ばす
// 引数: なし(node --test で実行する)
// 読むもの: このスキルと、同じ親のフォルダの下にある fixing-ui-alignment の scripts/fix-report.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const theirs = path.join(path.dirname(SKILL), 'fixing-ui-alignment', 'scripts', 'fix-report.mjs');

test('scripts/fix-report.mjs は、もう一方の直しのスキルの写しと同じ', { skip: !fs.existsSync(theirs) && '相手のスキルのフォルダがない' }, () => {
  assert.ok(fs.readFileSync(path.join(SKILL, 'scripts', 'fix-report.mjs')).equals(fs.readFileSync(theirs)));
});
