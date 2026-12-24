#!/usr/bin/env node
// 目的: read-requirements.mjs が、4 つの章と作業の順の表の行を持つ要件定義書から行と欄を JSON で出し、読めないとき、章がないとき、作業の順の表の行が 0 行のときに、理由とユーザーが次にすることの 2 行で止めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の read-requirements.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'read-requirements.mjs');
const doc = [
  '# 議事録の整理のスキルの要件定義書', '', '## 1. 要求', '', '- 何のために: 決定事項を残す', '',
  '### 作業の順(項目 16)', '', '| 番号 | 作業 | 見て決めること | 場合によって変えること |', '|---|---|---|---|', '| 1 | 議事録を書く | なし | なし |', '',
  '### ファイルの分け方(項目 7-1)', '', '- 分け方: 1 つのファイルにまとめる', '',
  '## 2. 受入条件', '', '## 3. リスクに関わる要件', '', '- 外部の接続: ない', '',
  '## 4. 要件', '', '### 入力の表', '', '| 入力の名前 | 種類 |', '|---|---|', '| 文字起こし | ファイル |', '',
  '### 出すものの表', '', '| 出すものの名前 | 種類 |', '|---|---|', '| 議事録 | ファイル |', '',
].join('\n');
const run = (text) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-requirements-'));
  try {
    const file = path.join(tmp, '要件定義書.md');
    if (text !== null) fs.writeFileSync(file, text);
    return spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
const stopped = (r, word) => {
  assert.equal(r.status, 1);
  // 使う人が、理由と直し方を 1 行ずつ読めるように、標準エラーが 2 行だけであることを確かめる
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
  assert.match(r.stderr, word);
};

test('4 つの章と作業の順の表の行を持つ要件定義書から、行と欄を出す', () => {
  const r = run(doc);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o.全文, doc);
  assert.deepEqual(o.作業の順の表の行, ['| 1 | 議事録を書く | なし | なし |']);
  assert.equal(o.ファイルの分け方, '- 分け方: 1 つのファイルにまとめる');
  assert.deepEqual(o.入力の表の行, ['| 文字起こし | ファイル |']);
  assert.deepEqual(o.出すものの表の行, ['| 議事録 | ファイル |']);
  assert.equal(o.リスクに関わる要件, '- 外部の接続: ない');
});

test('読めないとき、章がないとき、作業の順の表の行が 0 行のときは止める', () => {
  stopped(run(null), /読めない/);
  stopped(run(doc.replace('## 2. 受入条件', '## 2. その他')), /受入条件 がない/);
  stopped(run(doc.replace('| 1 | 議事録を書く | なし | なし |\n', '')), /作業の順の表の行 がない/);
});

test('小見出しか表の列が抜けた要件定義書は、抜けたものの名前を出して止める', () => {
  stopped(run(doc.replace('### ファイルの分け方(項目 7-1)', '### 分け方')), /小見出し「ファイルの分け方」/);
  stopped(run(doc.replace('### 出すものの表', '### 出力')), /小見出し「出すものの表」/);
  stopped(run(doc.replace('| 入力の名前 |', '| 名前 |')), /列「入力の名前」/);
});

test('引数の誤りは終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
