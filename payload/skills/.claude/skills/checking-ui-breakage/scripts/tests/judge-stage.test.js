#!/usr/bin/env node
// 目的: judge-stage.js の judgeStage が、段と事実を決まりの .sql に渡し、問題の先頭の 1 件と出す物を返し、SQL で変わる字を元に戻すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の judge-stage.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は全件合格、1 は不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { judgeStage } = require('../judge-stage.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'judge-stage-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const file = path.join(dir, '段の決まり.sql');
fs.writeFileSync(file, `-- 目的: 段と事実を受け取り、欄「悪い」の字ごとに問題を 1 件出す
CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 事(段, j) AS SELECT (SELECT 値 FROM 値 WHERE 名前 = '段'), 中身 FROM ファイル WHERE 名前 = '事実';
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT 段, l.value, '', 2 FROM 事, json_each(j, '$."悪い"') l;
CREATE VIEW 出す物(名前, 中身) AS SELECT '段', json_quote(段) FROM 事;
`);
const rules = path.relative(path.join(__dirname, '..'), file);

test('問題がないときは、bad が undefined で、出す物を返す', () => {
  const r = judgeStage(rules, '読み', { 悪い: [] });
  assert.strictEqual(r.bad, undefined);
  assert.strictEqual(r.出す物.段, '読み');
});

test('問題が 2 件あるときは、先頭の 1 件を返す', () => {
  const { bad } = judgeStage(rules, '読み', { 悪い: ['1 件目', '2 件目'] });
  assert.strictEqual(bad.場所, '読み');
  assert.strictEqual(bad.理由, '1 件目');
});

test('NUL と片方だけのサロゲートは、理由の中で元の字に戻る', () => {
  const word = '前\u0000中\ud800後';
  assert.strictEqual(judgeStage(rules, '読み', { 悪い: [word] }).bad.理由, word);
});
