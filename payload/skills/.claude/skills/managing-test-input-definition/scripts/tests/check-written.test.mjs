#!/usr/bin/env node
// 目的: check-written.mjs の終了コードが、そろっている場合に 0、欠けるか形に合わない場合に 1、引数の誤りで 2 になり、理由の行がパスと検査の名前を持つかを確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプト、assets/言葉の一覧.json、references/入力の定義.schema.json、.tools/node_modules の Ajv
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { createDefinition } from '../definition.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-written.mjs');
const call = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const run = (...a) => call(...a).status;
const voc = JSON.parse(fs.readFileSync(new URL('../../assets/言葉の一覧.json', import.meta.url), 'utf8'));

test('書いたファイルの有無と形で終了コードが決まり、理由の行がパスと検査の名前を持つ', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-written-'));
  try {
    const def = path.join(tmp, '入力の定義.json');
    assert.equal(run('確かめる', def), 0);
    // 足りない 2 つのファイルが、どちらも 1 回の実行で出るかを見る
    assert.match(call('直す', def).stderr, /^理由: .*入力の定義\.json\(検査: ファイルがあるか\).*入力の定義を確かめる\.html\(検査: ファイルがあるか\)\nユーザーが次にすること: /);
    fs.writeFileSync(def, '{');
    assert.match(call('直す', def).stderr, /検査: JSON として読めるか/);
    fs.writeFileSync(def, '{}');
    assert.match(call('直す', def).stderr, /検査: 形のファイルに合うか/);
    fs.writeFileSync(def, '\uFEFF' + JSON.stringify(createDefinition(voc)));
    fs.writeFileSync(path.join(tmp, '入力の定義を確かめる.html'), '');
    assert.match(call('直す', def).stderr, /検査: 空でないか/);
    fs.writeFileSync(path.join(tmp, '入力の定義を確かめる.html'), '<p></p>');
    assert.equal(run('直す', def), 0);
    assert.equal(run(), 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
