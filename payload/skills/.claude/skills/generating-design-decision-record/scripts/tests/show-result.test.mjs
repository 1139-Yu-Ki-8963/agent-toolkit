#!/usr/bin/env node
// 目的: show-result.mjs が、書いた状態(新しく書いた、上書きした、変更なし)ごとの 1 行目と、値、部品、規則、入れなかった決まり、出典の件数と、次の依頼の案内の 3 行を出し、引数の誤りと読めない決定の記録で終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-result.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'show-result.mjs');
const sampleScript = path.join(here, '..', 'make-sample.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-result-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('見本の決定の記録から、状態ごとの 1 行目と件数と案内の 3 行を出す', { skip: AJV_SKIP }, () => {
  assert.equal(spawnSync(process.execPath, [sampleScript, tmp]).status, 0);
  const record = path.join(tmp, 'sample-project', 'DESIGN.mdの決定の記録.json');
  const lines = (status) => run(record, '--status', status).stdout.trimEnd().split('\n');
  assert.deepEqual(lines('新しく書いた'), [
    `決定の記録を新しく書きました。値 3 件、部品 1 件、画面に出た見た目 2 件、規則 8 件、入れなかった決まり 0 件です。決定の記録: ${record}`,
    '規則の出典: 2 件(新規 2 件、版更新 0 件、作り直さない 0 件、雛形を使う 0 件)',
    '次は、generating-design-md-and-system-html で、この決定の記録から DESIGN.md とデザインシステムの HTML を作れます。',
  ]);
  assert.match(lines('上書きした')[0], /^決定の記録を上書きしました。値 3 件/);
  assert.match(lines('変更なし')[0], /^決定の記録は、今の選択から変わる箇所がなく、書き換えませんでした。値 3 件/);
});

test('引数の誤りと、読めない決定の記録は、終了コード 2 と中止の 2 行', () => {
  for (const r of [run(), run('x.md', '--status', '書いた'), run(path.join(tmp, 'ない.md'), '--status', '変更なし')]) {
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  }
});
