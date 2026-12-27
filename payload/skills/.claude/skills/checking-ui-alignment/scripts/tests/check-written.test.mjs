#!/usr/bin/env node
// 目的: check-written.mjs のテスト。書いたあとに変わったファイルと、ないファイルを見つけることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-written.mjs、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { writeOutputs } from '../write-outputs.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { runScript, sampleRoot } from './fixture.mjs';

test('同じなら 0、変わったか、ないなら 1 で終わる', { skip: AJV_SKIP }, async (t) => {
  const { tmp, project } = await sampleRoot(t);
  writeOutputs(tmp, false);
  assert.equal(runScript('check-written.mjs', '--tmp', tmp).code, 0);
  const skipped = path.join(project, 'ui-check-results/直さないと決めたずれの一覧.json');
  fs.mkdirSync(path.dirname(skipped), { recursive: true });
  fs.writeFileSync(skipped, '{}');
  assert.match(runScript('check-written.mjs', '--tmp', tmp).err, /直さないと決めたずれの一覧.json が形に合わない/);
  fs.rmSync(skipped);
  const html = path.join(project, 'e2e/reports/orders.整列のレポート.html');
  fs.appendFileSync(html, 'x');
  assert.match(runScript('check-written.mjs', '--tmp', tmp).err, /書いた中身と違う/);
  fs.rmSync(html);
  assert.equal(runScript('check-written.mjs', '--tmp', tmp).code, 1);
});
