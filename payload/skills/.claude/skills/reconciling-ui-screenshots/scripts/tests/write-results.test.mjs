#!/usr/bin/env node
// 目的: write-results.mjs が、報告のフォルダを新しく書いて 0、中身が同じなら書かずに 3、中身が違うときは許しなしで 4、許しありで置き換えて 0、材料がないとき 2 で終わるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { differing, treeHashes } from '../write-results.mjs';
import { writeJson } from '../vrt-lib.mjs';
import { fullPlan } from './fixtures.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-results.mjs');

test('differing は、違うパスと片方にしかないパスを並べる', () => {
  assert.deepEqual(differing({ a: '1', b: '2' }, { a: '1', b: '3', c: '4' }), ['b', 'c']);
  assert.deepEqual(treeHashes('/存在しないフォルダ'), {});
});

test('write-results.mjs は、書く、同じなら書かない、違うときは許しがあるときだけ置き換える', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-results-'));
  try {
    const run = (...a) => spawnSync(process.execPath, [script, '--tmp', tmp, ...a], { encoding: 'utf8' });
    assert.equal(run().status, 2);
    const e2e = path.join(tmp, 'app', 'e2e');
    writeJson(path.join(tmp, 'plan.json'), fullPlan(e2e));
    fs.mkdirSync(path.join(tmp, 'result', '差の画像'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'result', '見た目の差のレポート.html'), '<html>1</html>');
    fs.writeFileSync(path.join(tmp, 'result', '差の画像', 'a.png'), 'png');
    let r = run();
    assert.equal(r.status, 0, r.stderr);
    const dest = path.join(e2e, 'reports', '見た目の差');
    assert.equal(fs.readFileSync(path.join(dest, '差の画像', 'a.png'), 'utf8'), 'png');
    assert.equal(run().status, 3, '同じ中身');
    fs.writeFileSync(path.join(tmp, 'result', '見た目の差のレポート.html'), '<html>2</html>');
    r = run();
    assert.equal(r.status, 4);
    assert.match(r.stdout, /違う: 見た目の差のレポート\.html/);
    assert.equal(fs.readFileSync(path.join(dest, '見た目の差のレポート.html'), 'utf8'), '<html>1</html>', '許しがないときは書かない');
    fs.rmSync(path.join(tmp, 'result', '差の画像'), { recursive: true });
    r = run('--overwrite');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(path.join(dest, '見た目の差のレポート.html'), 'utf8'), '<html>2</html>');
    assert.ok(!fs.existsSync(path.join(dest, '差の画像')), '前の結果の画像を残さない');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
