#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに表示の .txt と検査の報告の .html を書き、2 回流して同じ中身になり、samples/ の見本と 1 字も違わず、引数の誤りで 2 を返すかを確かめる
// 引数: なし
// 読むもの: samples/ の見本、tests/loan-sample/ の文書
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AJV_SKIP } from './ajv-skip.mjs';
import { SCRIPTS, mkTmp, runNode } from './ledger-fixture.mjs';

test('make-sample.mjs は、毎回同じ見本を書き、samples/ と 1 字も違わない', { skip: AJV_SKIP }, () => {
  const tmp = mkTmp('make-sample');
  try {
    const a = path.join(tmp, 'a');
    const b = path.join(tmp, 'b');
    assert.equal(runNode('make-sample.mjs', [a]).status, 0);
    assert.equal(runNode('make-sample.mjs', [b]).status, 0);
    assert.deepEqual(fs.readdirSync(a).sort(), ['検査の報告.html', '検査の結果の表示.txt']);
    for (const n of fs.readdirSync(a)) {
      assert.equal(fs.readFileSync(path.join(a, n), 'utf8'), fs.readFileSync(path.join(b, n), 'utf8'), `${n} が 2 回で同じ`);
      assert.equal(fs.readFileSync(path.join(a, n), 'utf8'), fs.readFileSync(path.join(SCRIPTS, '..', 'samples', n), 'utf8'), `${n} が samples/ と同じ`);
    }
    assert.equal(runNode('make-sample.mjs', []).status, 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('samples/ の見本は、変わったかもしれない、変わったかもしれない見出し、承認済みの上流なし、ずれを 1 件以上出す', () => {
  const shown = fs.readFileSync(path.join(SCRIPTS, '..', 'samples', '検査の結果の表示.txt'), 'utf8');
  for (const name of ['ずれ', '変わったかもしれない', '変わったかもしれない見出し', '承認済みの上流なし']) {
    const m = shown.match(new RegExp(`^- ${name}: (\\d+) 件$`, 'm'));
    assert.ok(m && Number(m[1]) >= 1, `${name} が 1 件以上: ${m?.[0]}`);
  }
  const html = fs.readFileSync(path.join(SCRIPTS, '..', 'samples', '検査の報告.html'), 'utf8');
  assert.ok(html.includes('<h2>変わったかもしれない見出し(1 件)</h2>'), '見出しの一覧が HTML にある');
  assert.ok(/<h2>ずれ\([1-9]\d* 件\)<\/h2>/.test(html), 'ずれの一覧が HTML にある');
});
