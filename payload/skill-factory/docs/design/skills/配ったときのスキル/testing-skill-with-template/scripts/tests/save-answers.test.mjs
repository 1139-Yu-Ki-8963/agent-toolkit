#!/usr/bin/env node
// 目的: save-answers.mjs が、JSON の配列だけの返り値から判定者の返り値の書く中身を一時フォルダに文字のまま作って書く一覧を出し、実行日時のフォルダには書かず、形の違う返り値とない返り値と既にある判定者の返り値では 1 つも書く中身を作らずに中止の 2 行と 1 を返し、3 体目の返り値の理由を分けるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeWorkspace, runIn, readJson, prepare } from './fixture.mjs';

test('JSON の配列だけの返り値の書く中身を作り、実行日時のフォルダには書かず、形が違うときと既にあるときは作らずに中止する', () => {
  const w = makeWorkspace();
  try {
    const run = path.join(w.root, prepare(w));
    const staged = (n) => path.join(w.tmp, '書く中身', `判定者の返り値-${n}.json`);
    const give = (n, text) => fs.writeFileSync(path.join(w.tmp, `判定者の返り値-${n}.json`), text);
    give(1, '[\n  {"ケース":"4"}\n]\n');
    give(2, '判定しました。\n[]\n');
    let r = runIn(w, 'save-answers.mjs', w.tmp, '1', '2');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: 判定者の返り値が決めた形と違う\(判定しました。\)。$/m);
    assert.equal(fs.existsSync(staged(1)), false, '1 つでも形が違えば、書く中身を 1 つも作らない');
    give(2, '[]');
    r = runIn(w, 'save-answers.mjs', w.tmp, '1', '2');
    assert.equal(r.status, 0, r.stderr);
    for (const n of [1, 2]) assert.equal(fs.existsSync(path.join(run, `判定者の返り値-${n}.json`)), false, '判定者の返り値の置き場には書かない');
    assert.equal(fs.readFileSync(staged(1), 'utf8'), '[\n  {"ケース":"4"}\n]\n', '書く中身は返り値の文字のまま');
    assert.equal(fs.readFileSync(staged(2), 'utf8'), '[]');
    const out = JSON.parse(r.stdout);
    assert.deepEqual(out, { 書く一覧: [1, 2].map((n) => ({ 書くパス: path.join(run, `判定者の返り値-${n}.json`), 一時フォルダの中のパス: staged(n) })) });
    assert.deepEqual(readJson(w, '書く一覧.json'), out, '書く一覧.json に、標準出力と同じ JSON を書く');
    // 実行者がファイルを書くツールで 1 つ目だけを書いたあとに、もう一度渡す
    fs.copyFileSync(staged(1), path.join(run, '判定者の返り値-1.json'));
    fs.rmSync(path.join(w.tmp, '書く中身'), { recursive: true });
    r = runIn(w, 'save-answers.mjs', w.tmp, '1', '2');
    assert.equal(r.status, 1, '判定者の返り値が 1 つでも既にあるときは 1');
    assert.match(r.stderr, /^理由: .*判定者の返り値-1\.json が既にある。$/m);
    assert.equal(fs.existsSync(staged(2)), false, '既にあるときは、書く中身を 1 つも作らない');
    r = runIn(w, 'save-answers.mjs', w.tmp, '3');
    assert.equal(r.status, 1, '3 体目の返り値がないときは 1');
    assert.match(r.stderr, /^理由: 3 体目の判定者の返り値が決めた形と違う\(返り値がない\)。$/m);
    assert.equal(runIn(w, 'save-answers.mjs', w.tmp, '4').status, 2, '番号が 1 から 3 でないときは 2');
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});
