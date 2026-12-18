#!/usr/bin/env node
// 目的: check-test-cases-json.js が、形の確かめ(check-shape.mjs と形のファイル)のあとに、形で書けない決まり(ID と識別の重複、先に行うテストケースの循環、仮の番号と指摘の番号と ID が節にあること、網羅の ○ と ×、扱いごとの決まり、識別の作り方)を外れにし、通る例を通すことを確かめる。
// 引数: なし
// 読むもの: ../check-test-cases-json.js、見本の JSON/テストケース-単体.json、見本の JSON/テストケース-結果-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { validate, validateObject, identityOf } = createRequire(import.meta.url)('../check-test-cases-json.js');
const samples = path.join(here, '見本の JSON');
const load = (name) => JSON.parse(fs.readFileSync(path.join(samples, name), 'utf8'));
const base = () => load('テストケース-単体.json');
const results = () => load('テストケース-結果-単体.json');
const has = (errors, text) => assert.ok(errors.some((e) => e.includes(text)), `「${text}」を含む外れがない: ${JSON.stringify(errors)}`);
// 識別を作り直して、識別の食い違い以外の外れだけを見る
const refresh = (o) => {
  o['テストケース'].forEach((t) => { t['識別'] = identityOf('テストケース', t); });
  return o;
};

test('通る例: 全件が実行前の見本と、結果入りの見本が外れなし', { skip: AJV_SKIP }, () => {
  assert.deepEqual(validateObject(base()), []);
  assert.deepEqual(validateObject(results()), []);
});

test('形の外れ(Ajv): 欄の抜け、空の値、決まった値の外、型の誤り、決まった欄の外の欄を、欄の場所つきで外れにする', { skip: AJV_SKIP }, () => {
  let o = base(); delete o['確かめる範囲']; has(validateObject(o), '/確かめる範囲: 必須の欄がない');
  o = base(); delete o['テストケース'][0]['準備']; has(validateObject(o), '/テストケース/0/準備: 必須の欄がない');
  o = base(); delete o['節']['網羅']; has(validateObject(o), '/節/網羅: 必須の欄がない');
  o = base(); delete o['テストケース'][0]['識別']; has(validateObject(o), '/テストケース/0/識別: 必須の欄がない');
  o = base(); delete o['節']['テストベースへの指摘'][0]['引用']; has(validateObject(o), '/節/テストベースへの指摘/0/引用: 必須の欄がない');
  o = base(); o['テストケース'][0]['確かめること'] = ''; has(validateObject(o), '/テストケース/0/確かめること: 文字列が 1 文字未満');
  o = base(); o['テストケース'][0]['手順'] = []; has(validateObject(o), '/テストケース/0/手順: 配列の要素が 1 件未満');
  o = base(); o['テストベース'] = []; has(validateObject(o), '/テストベース: 配列の要素が 1 件未満');
  o = base(); o['工程'] = '画面'; has(validateObject(o), '/工程: 値が');
  o = base(); o['節']['網羅'][0]['種類'] = '何か'; has(validateObject(o), '/節/網羅/0/種類: 値が');
  o = base(); o['テストケース'][0]['結果']['結果'] = '成功'; has(validateObject(o), '/テストケース/0/結果');
  o = results(); o['テストケース'][0]['結果']['実施した環境'] = ''; has(validateObject(o), '/テストケース/0/結果');
  o = results(); o['テストケース'][2]['結果']['修正の提案'][0]['承認'] = '済'; has(validateObject(o), '/テストケース/2/結果');
  o = results(); o['テストケース'][0]['結果']['証跡'][0]['パス'] = '/abs/a.png'; has(validateObject(o), '/テストケース/0/結果');
  o = base(); o['テストケース'][0]['ID'] = 'T1'; has(validateObject(o), '/テストケース/0/ID: 値が正規表現');
  o = base(); o['テストケース'][0]['手順'][0]['手順'] = 3; has(validateObject(o), '/テストケース/0/手順/0/手順: 値の型が string でない');
  o = base(); o['テストケース'][0]['作った人'] = '誰か'; has(validateObject(o), '/テストケース/0/作った人: 形にない欄がある');
  o = base(); o['節']['何かの節'] = []; has(validateObject(o), '/節/何かの節: 形にない欄がある');
  o = base(); o['節']['テストベースへの指摘'][0]['指紋'] = { 'fileQuote/v1': 'x' }; has(validateObject(o), 'fileQuote~1v1: 値が正規表現');
  o = base(); o['節']['今回の状態']['指摘の状態'][0]['状態'] = '増えた'; has(validateObject(o), '/節/今回の状態/指摘の状態/0/状態: 値が');
  assert.ok(validateObject([]).length > 0 && validateObject(null).length > 0, '配列と null は、形の外れ');
});

test('識別: 作り方と食い違う識別と、重複する識別を外れにする。後の回で書き換わる欄を変えても識別は変わらない', () => {
  let o = base(); o['テストケース'][0]['識別'] = '0000000000000000'; has(validate(o), 'テストケース[0].識別: 識別が、対象とテスト観点と確かめることとテスト技法から作った値');
  o = base(); o['テストケース'][0]['準備'] = '別の準備'; o['テストケース'][0]['手順'][0]['手順'] = '別の手順'; assert.deepEqual(validate(o), []);
  o = base(); o['節']['仮に決めた点'][0]['仮に決めた中身'] = '決めた: 別の値'; assert.deepEqual(validate(o), []);
  o = base(); o['節']['仮に決めた点'][0]['識別'] = '0000000000000000'; has(validate(o), '節.仮に決めた点[0].識別');
  o = base(); o['節']['テストベースへの指摘'][0]['識別'] = '0000000000000000'; has(validate(o), '節.テストベースへの指摘[0].識別');
  o = base(); o['節']['読んだ範囲']['候補'][0]['識別'] = '0000000000000000'; has(validate(o), '節.読んだ範囲.候補[0].識別');
  const a = identityOf('テストケース', base()['テストケース'][0]);
  assert.equal(a, identityOf('テストケース', JSON.parse(JSON.stringify(base()['テストケース'][0]))), '同じ入力は同じ識別');
  assert.notEqual(a, identityOf('テストケース', base()['テストケース'][0], 1), '同じ中身の 2 件目は、番号を足して分ける');
  o = base(); o['テストケース'][1] = { ...o['テストケース'][0], ID: 'TC-002' }; has(validate(o), '識別が、対象とテスト観点と確かめることとテスト技法から作った値');
});

test('空でない期待結果と、開始する画面の URL と仮の番号: 両方が空のとき外れにする', () => {
  let o = base(); o['テストケース'][0]['手順'].forEach((s) => { s['期待結果'] = ''; }); has(validate(o), '空でない期待結果を持つ手順が 1 つもない');
  o = base(); o['テストケース'][0]['前提条件']['開始する画面']['URL'] = ''; o['テストケース'][0]['前提条件']['開始する画面']['仮の番号'] = []; has(validate(o), 'URL と 仮の番号 の両方が空');
});

test('先に行うテストケース: 存在しない ID と循環を外れにする', () => {
  let o = base(); o['テストケース'][1]['先に行うテストケース'] = ['TC-099']; has(validate(o), '存在しない ID を指す: TC-099');
  o = base(); o['テストケース'][0]['先に行うテストケース'] = ['TC-002']; o['テストケース'][1]['先に行うテストケース'] = ['TC-001']; has(validate(o), '循環している');
  o = base(); o['テストケース'][0]['先に行うテストケース'] = ['TC-001']; has(validate(o), '循環している');
  o = base(); o['テストケース'][1]['先に行うテストケース'] = ['TC-001']; assert.deepEqual(validate(o), []);
});

test('ID と仮の番号: 重複 ID、節にない仮の番号、重複した番号を外れにする', () => {
  let o = base(); o['テストケース'][1]['ID'] = 'TC-001'; has(validate(o), 'ID が重複している: TC-001');
  o = base(); o['テストケース'][0]['前提条件']['事前のデータ']['仮の番号'] = [9]; has(validate(o), '節.仮に決めた点に無い番号: 仮-9');
  o = base(); o['節']['仮に決めた点'][1]['番号'] = 1; has(validate(o), '番号が重複している: 仮-1');
  o = base(); o['節']['読んだ範囲']['候補'].push({ ...o['節']['読んだ範囲']['候補'][0] }); has(validate(o), '番号が重複している: 候補-');
});

test('節の中: 網羅の ○ と ×、存在しないテストケース、指摘の番号、扱いごとの決まりを確かめる', () => {
  let o = base(); o['節']['網羅'][0]['網羅'] = '×'; has(validate(o), '網羅が × なのに');
  o = base(); o['節']['網羅'][0]['テストケース'] = ['TC-050']; has(validate(o), '存在しないテストケースの ID: TC-050');
  o = base(); o['節']['足りない箇所'][0]['指摘'] = '指摘-9'; has(validate(o), '節.テストベースへの指摘に無い番号: 指摘-9');
  o = base(); o['節']['テストしない範囲'].pop(); has(validate(o), '決まった行がない');
  o = base(); o['節']['テスト技法の選定'][0]['技法']['状態遷移テスト']['指摘'] = ''; has(validate(o), '指摘-<番号> の形でない');
  o = base(); o['節']['トレーサビリティ'][1]['決まり'] = null; has(validate(o), '決まりを挙げた のとき、null は外れ');
  o = base(); o['節']['トレーサビリティ'][1]['終了行'] = 0; has(validate(o), '開始行より小さい');
  o = base(); o['節']['テストベースへの指摘'][0]['問題'] = '句点がない'; has(validate(o), '問題: 末尾が「。」でない');
  o = base(); o['節']['テストベースへの指摘'][1]['番号'] = 1; has(validate(o), '番号が重複している: 1');
});

test('節「今回の状態」: 増えた指摘と残った指摘と指摘の状態は一覧にない番号を外れにし、消えた指摘は持ってよい', () => {
  let o = base(); o['節']['今回の状態']['消えた指摘'] = ['指摘-9']; assert.deepEqual(validate(o), []);
  o = base(); o['節']['今回の状態']['増えた指摘'] = ['指摘-9']; has(validate(o), '節.テストベースへの指摘に無い番号: 指摘-9');
  o = base(); o['節']['今回の状態']['残った指摘'] = ['指摘-8']; has(validate(o), '節.テストベースへの指摘に無い番号: 指摘-8');
  o = base(); o['節']['今回の状態']['指摘の状態'] = [{ 指紋: 'fileQuote/v1:' + '0'.repeat(32), 状態: '新しく出た', 番号: '指摘-9' }]; has(validate(o), '節.今回の状態.指摘の状態[0].番号');
  o = base(); o['節']['今回の状態']['中身が変わったテストケース'] = [{ ID: 'TC-077', 作り直した列: ['準備'] }]; has(validate(o), '存在しないテストケースの ID: TC-077');
  o = base(); o['節']['今回の状態']['追加したテストケース'] = ['TC-077']; has(validate(o), '存在しないテストケースの ID: TC-077');
});

test('CLI: 通る例は 0、外れは 1 と標準エラー、引数なしは 2', () => {
  const script = path.join(here, '..', 'check-test-cases-json.js');
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'tcj-'));
  try {
    const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
    assert.equal(run(path.join(samples, 'テストケース-単体.json')).status, 0);
    const bad = path.join(tmp, 'bad.json');
    const o = base(); o['テストケース'][1]['ID'] = 'TC-001'; fs.writeFileSync(bad, JSON.stringify(o));
    const r = run(bad);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes('ID が重複している: TC-001'));
    assert.match(r.stderr, /^理由: /);
    fs.writeFileSync(bad, '{');
    assert.equal(run(bad).status, 1);
    assert.equal(run().status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
