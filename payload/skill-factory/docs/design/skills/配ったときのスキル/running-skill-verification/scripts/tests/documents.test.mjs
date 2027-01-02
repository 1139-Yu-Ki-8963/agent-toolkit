#!/usr/bin/env node
// 目的: documents.mjs が、リンク切れを見つけ、辞書がないときに飛ばしたことを言うかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { brokenLinks, checkCopies } from '../documents.mjs';

test('documents.mjs の外れの一覧', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'documents-'));
  const saved = process.env.TEXTLINT_JS;
  delete process.env.TEXTLINT_JS;
  try {
    const file = path.join(dir, 'a.md');
    fs.writeFileSync(path.join(dir, 'あ.md'), '');
    fs.writeFileSync(file, '[1](%E3%81%82.md#x) [2](none.md) [3](https://example.com) [4](#x) [5](/x)');
    assert.deepEqual(brokenLinks(file), ['none.md']);
    const found = checkCopies([{ 写し: file, 調べる場所: file }, { 写し: path.join(dir, 'b.txt'), 調べる場所: path.join(dir, 'b.txt') }]);
    assert.deepEqual(found.外れ.map((x) => [x.番号, x.パス, x.確かめ]), [[1, file, 'リンク先のファイルがない: none.md']]);
    assert.equal(found.禁止語の確かめ, '飛ばした');
    assert.equal(checkCopies([]).禁止語の確かめ, '対象なし');
  } finally {
    if (saved !== undefined) process.env.TEXTLINT_JS = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('辞書が ai-words-dict.json でも banned-words.sql でも禁止語を調べ、textlint が結果を返さないときは飛ばしたと言う', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'documents-words-'));
  const saved = { TEXTLINT_JS: process.env.TEXTLINT_JS, TEXTLINT_DIR: process.env.TEXTLINT_DIR };
  const file = path.join(dir, 'a.md');
  const [fake, json, sql] = ['textlint.cjs', 'ai-words-dict.json', 'banned-words.sql'].map((n) => path.join(dir, n));
  const check = () => { const r = checkCopies([{ 写し: file, 調べる場所: file }]); return [r.禁止語の確かめ, r.外れ.map((x) => x.確かめ)]; };
  // 偽の textlint: 受け取った --rulesdir の次の値が期待と同じときだけ、指摘を 1 件返す
  const expect = (rules) => fs.writeFileSync(fake, `const i = process.argv.indexOf('--rulesdir'); console.log(JSON.stringify([{ messages: (i < 0 ? null : process.argv[i + 1]) === ${JSON.stringify(rules)} ? [1] : [] }]));`);
  Object.assign(process.env, { TEXTLINT_JS: fake, TEXTLINT_DIR: dir });
  try {
    for (const f of [file, json, path.join(dir, '.textlintrc.json')]) fs.writeFileSync(f, '{}');
    expect(null);
    assert.deepEqual(check(), ['した', ['禁止語がある']]);
    fs.renameSync(json, sql);
    assert.deepEqual(check(), ['した', []]);
    expect(dir);
    assert.deepEqual(check(), ['した', ['禁止語がある']]);
    fs.writeFileSync(fake, 'console.error("設定を読めない")');
    assert.deepEqual(check(), ['飛ばした', []]);
    expect(dir);
    fs.rmSync(sql);
    assert.deepEqual(check(), ['飛ばした', []]);
  } finally {
    for (const [name, v] of Object.entries(saved)) if (v === undefined) delete process.env[name]; else process.env[name] = v;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
