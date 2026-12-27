#!/usr/bin/env node
// 目的: scripts/e2e-code-scan.mjs が、ほかの E2E の 2 つのスキルの同じ名前のファイルと 1 字も違わないことを確かめる。相手のスキルのフォルダ(同じ親のフォルダの下)がないときは、比べを飛ばす
// 引数: なし(node --test で実行する)
// 読むもの: このスキルと、同じ親のフォルダの下にある automating-e2e-test-execution と setting-up-e2e-test-harness の scripts/e2e-code-scan.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = fs.realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));

for (const other of ['automating-e2e-test-execution', 'setting-up-e2e-test-harness']) {
  const theirs = path.join(path.dirname(SKILL), other, 'scripts', 'e2e-code-scan.mjs');
  test(`scripts/e2e-code-scan.mjs は、${other} の写しと同じ`, { skip: !fs.existsSync(theirs) && `${other} のフォルダがない` }, () => {
    assert.ok(fs.readFileSync(path.join(SKILL, 'scripts', 'e2e-code-scan.mjs')).equals(fs.readFileSync(theirs)));
  });
}
