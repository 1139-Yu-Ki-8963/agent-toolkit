#!/usr/bin/env node
// 目的: check-shape.mjs の終了コードが、合う JSON で 0、外れで 1、閉じていない形のファイルで 1、読めないファイルと引数の誤りで 2 になり、外れの行が場所と直し方を持つかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-shape.mjs');
test('check-shape.mjs は、合う JSON で 0、外れで 1、閉じていない形のファイルで 1、読めないファイルと引数の誤りで 2 を返し、外れの行が場所と直し方を持つ', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-shape-'));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const w = (name, v) => { const p = path.join(tmp, name); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v)); return p; };
  try {
    const schema = w('形.json', {
      type: 'object', additionalProperties: false, required: ['名前', '種別', '一覧'],
      properties: {
        名前: { type: 'string', minLength: 1 },
        種別: { enum: ['あ', 'い'] },
        // 字の形が合わない外れも作れるように、番号を数字だけに限る
        一覧: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['番号'], properties: { 番号: { type: 'string', pattern: '^[0-9]+$' } } } },
      },
    });
    assert.equal(run(schema, w('合う.json', { 名前: 'りんご', 種別: 'あ', 一覧: [{ 番号: '12' }] })).status, 0, '合うとき');
    const miss = run(schema, w('欠け.json', { 名前: '', 種別: 'う', 余分: 1, 一覧: [{ 番号: 'x' }, {}] }));
    assert.equal(miss.status, 1, '外れのとき');
    const lines = miss.stderr.trim().split('\n');
    assert.ok(lines.length >= 5, '全件を出す: ' + miss.stderr);
    // 1 行が、JSON の中の場所(「/」で始まる)と直し方の両方を持つ
    for (const l of lines) assert.match(l, /^\/[^:]*: .*直し方: /, '場所と直し方を持つ: ' + l);
    assert.ok(miss.stderr.includes('/余分:'), '余分な欄の場所');
    assert.ok(miss.stderr.includes('/一覧/1/番号:'), '必須の欄の場所');
    assert.ok(miss.stderr.includes('/一覧/0/番号:'), '配列の中の場所');

    const open = w('開いた形.json', { type: 'object', properties: { a: { type: 'string' } } });
    const o = run(open, w('空.json', {}));
    assert.equal(o.status, 1, '閉じていない形');
    assert.ok(o.stderr.includes('閉じていない') && o.stderr.includes('必須がない') && o.stderr.includes('空の文字列を許す'), o.stderr);
    assert.ok(o.stderr.includes('/properties/a'), '形のファイルの場所');

    assert.equal(run(w('壊れ.json', '{'), w('空2.json', {})).status, 2, '形のファイルが読めない');
    assert.equal(run(schema, path.join(tmp, 'ない.json')).status, 2, 'JSON が読めない');
    assert.equal(run(schema).status, 2, '引数が足りない');
    assert.ok(run(schema).stderr.includes('直し方'), '引数の誤りの文');
    console.log('check-shape.test.mjs: すべて合格');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
