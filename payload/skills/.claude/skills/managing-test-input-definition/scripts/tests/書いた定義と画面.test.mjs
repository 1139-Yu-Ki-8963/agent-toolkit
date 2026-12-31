#!/usr/bin/env node
// 目的: 決まり/書いた定義と画面.sql の終了コードが、そろっている場合に 0、欠けるか形に合わない場合に 1、引数の誤りで 2 になり、理由がパスと検査の名前を持つかを確かめる
// 引数: なし
// 読むもの: 決まり/書いた定義と画面.sql、shared/確かめる.mjs、assets/言葉の一覧.json、../共通/references/入力の定義.schema.json、.tools/node_modules の Ajv
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { createDefinition } from '../definition.mjs';
import { SCREEN_NAME } from '../definition.mjs';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const call = (...a) => spawnSync(process.execPath, [path.join(S, '../../共通/scripts/shared', '確かめる.mjs'), path.join(S, '決まり/書いた定義と画面.sql'), ...a], { encoding: 'utf8' });
const files = (def) => call(`定義の道:=${def}`);
const shape = (def) => call('--形', `定義=${path.join(S, '..', 'references', '入力の定義.schema.json')}`, `定義の道:=${def}`, `定義=${def}`);
const voc = JSON.parse(fs.readFileSync(new URL('../../assets/言葉の一覧.json', import.meta.url), 'utf8'));

test('書いたファイルの有無と形で終了コードが決まり、理由がパスと検査の名前を持つ', { skip: AJV_SKIP }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'written-'));
  try {
    const def = path.join(tmp, '入力の定義.json');
    // 足りない 2 つのファイルが、どちらも 1 回の実行で出るかを見る
    let r = files(def);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /入力の定義\.json\(検査: ファイルがあるか\).*入力の定義を確かめる\.html\(検査: ファイルがあるか\)/);
    fs.writeFileSync(def, '{');
    r = shape(def);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /JSON として読めない/);
    fs.writeFileSync(def, '{}');
    r = shape(def);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /定義 の \//);
    fs.writeFileSync(def, '\uFEFF' + JSON.stringify(createDefinition(voc)));
    fs.writeFileSync(path.join(tmp, SCREEN_NAME), '');
    assert.match(files(def).stdout, /検査: 空でないか/);
    assert.equal(shape(def).status, 1);
    fs.writeFileSync(path.join(tmp, SCREEN_NAME), '<p></p>');
    assert.equal(files(def).status, 0);
    assert.equal(shape(def).status, 0);
    assert.equal(call().status, 2);
    assert.equal(files('').status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
