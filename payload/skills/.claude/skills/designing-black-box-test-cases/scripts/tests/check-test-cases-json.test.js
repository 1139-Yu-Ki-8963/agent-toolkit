#!/usr/bin/env node
// 目的: check-test-cases-json.js の validate が、通る例を通し、外れの例(欄の抜け、空の値、決まった値の外、実行前でない行の空でない欄、存在しない先行 ID、重複 ID、循環、仮の番号の誤り)を外れにするかと、CLI の終了コードを確かめる。
// 引数: なし
// 読むもの: ../check-test-cases-json.js、../../samples/テストケース-単体.json、../../samples/テストケース-結果-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validate } = require('../check-test-cases-json.js');

const samples = path.join(__dirname, '..', '..', 'samples');
const load = (name) => JSON.parse(fs.readFileSync(path.join(samples, name), 'utf8'));
const base = () => load('テストケース-単体.json');
const results = () => load('テストケース-結果-単体.json');
const has = (errors, text) => assert.ok(errors.some((e) => e.includes(text)), `「${text}」を含む外れがない: ${JSON.stringify(errors)}`);

test('通る例: 全件が実行前の見本と、結果入りの見本が外れなし', () => {
  assert.deepEqual(validate(base()), []);
  assert.deepEqual(validate(results()), []);
});

test('欄の抜け: トップの欄、テストケースの欄、節の欄を外れにする', () => {
  let o = base(); delete o['確かめる範囲']; has(validate(o), '確かめる範囲: 欄がない');
  o = base(); delete o['テストケース'][0]['準備']; has(validate(o), 'テストケース[0].準備: 欄がない');
  o = base(); delete o['節']['網羅']; has(validate(o), '節.網羅: 欄がない');
  o = base(); delete o['テストケース'][1]['結果']['実施日']; has(validate(o), '実施日: 欄がない');
});

test('空の値: 空の文字列と、空の配列を外れにする', () => {
  let o = base(); o['テストケース'][0]['確かめること'] = ''; has(validate(o), '確かめること: 空の値');
  o = base(); o['テストケース'][0]['手順'] = []; has(validate(o), '手順: 空の配列');
  o = base(); o['テストケース'][0]['手順'].forEach((s) => { s['期待結果'] = ''; }); has(validate(o), '空でない期待結果を持つ手順が 1 つもない');
  o = base(); o['テストベース'] = []; has(validate(o), 'テストベース: 空の配列');
  o = base(); o['節']['仮に決めた点'][0]['仮に決めた中身'] = ' '; has(validate(o), '仮に決めた中身: 空の値');
});

test('決まった値の外: 結果、工程、承認、種類を外れにする', () => {
  let o = base(); o['テストケース'][0]['結果']['結果'] = '成功'; has(validate(o), '決まった値(合格、不合格、保留、実行前)の外');
  o = base(); o['工程'] = '画面'; has(validate(o), '工程: 決まった値');
  o = results(); o['テストケース'][2]['結果']['修正の提案'][0]['承認'] = '済'; has(validate(o), '承認: 決まった値');
  o = base(); o['節']['網羅'][0]['種類'] = '何か'; has(validate(o), '種類: 決まった値');
});

test('結果の値ごとの必須の欄: 合格と不合格は 5 欄、保留は保留の理由、実行前は空', () => {
  let o = results(); o['テストケース'][0]['結果']['実施した環境'] = ''; has(validate(o), '結果.実施した環境: 結果が 合格 のとき、空の値は外れ');
  o = results(); o['テストケース'][1]['結果']['実際の結果'] = []; has(validate(o), '結果.実際の結果: 結果が 不合格 のとき、空の値は外れ');
  o = results(); o['テストケース'][2]['結果']['保留の理由'] = ''; has(validate(o), '結果.保留の理由: 結果が 保留 のとき、空の値は外れ');
  o = results(); o['テストケース'][3]['結果']['実施者'] = '誰か'; has(validate(o), '結果が 実行前 のとき、空でない値は外れ');
  o = results(); o['テストケース'][0]['結果']['実施日'] = '12/10'; has(validate(o), 'YYYY-MM-DD');
  o = results(); o['テストケース'][0]['結果']['証跡'][0]['パス'] = '/abs/a.png'; has(validate(o), '相対パスでない');
});

test('先に行うテストケース: 存在しない ID と循環を外れにする', () => {
  let o = base(); o['テストケース'][1]['先に行うテストケース'] = ['TC-099']; has(validate(o), '存在しない ID を指す: TC-099');
  o = base(); o['テストケース'][0]['先に行うテストケース'] = ['TC-002']; o['テストケース'][1]['先に行うテストケース'] = ['TC-001']; has(validate(o), '循環している');
  o = base(); o['テストケース'][0]['先に行うテストケース'] = ['TC-001']; has(validate(o), '循環している');
  o = base(); o['テストケース'][1]['先に行うテストケース'] = ['TC-001']; assert.deepEqual(validate(o), []);
});

test('ID と仮の番号: 重複 ID、形の誤り、整数でない仮の番号、節にない仮の番号を外れにする', () => {
  let o = base(); o['テストケース'][1]['ID'] = 'TC-001'; has(validate(o), 'ID が重複している: TC-001');
  o = base(); o['テストケース'][0]['ID'] = 'T1'; has(validate(o), '形が TC-<番号> でない');
  o = base(); o['テストケース'][0]['前提条件']['開始する画面']['仮の番号'] = ['1']; has(validate(o), '仮の番号[0]: 1 以上の整数でない');
  o = base(); o['テストケース'][0]['前提条件']['開始する画面']['仮の番号'] = [1.5]; has(validate(o), '1 以上の整数でない');
  o = base(); o['テストケース'][0]['前提条件']['事前のデータ']['仮の番号'] = [9]; has(validate(o), '節.仮に決めた点に無い番号: 仮-9');
  o = base(); o['節']['仮に決めた点'][1]['番号'] = 1; has(validate(o), '番号が重複している: 仮-1');
});

test('節の中: 網羅の ○ と ×、存在しないテストケース、指摘の番号を確かめる', () => {
  let o = base(); o['節']['網羅'][0]['網羅'] = '×'; has(validate(o), '網羅が × なのに');
  o = base(); o['節']['網羅'][0]['テストケース'] = ['TC-050']; has(validate(o), '存在しないテストケースの ID: TC-050');
  o = base(); o['節']['足りない箇所'][0]['指摘'] = '指摘-9'; has(validate(o), '節.テストベースへの指摘に無い番号: 指摘-9');
  o = base(); o['節']['テストしない範囲'].pop(); has(validate(o), '決まった行がない');
  o = base(); o['節']['テスト技法の選定'][0]['技法']['状態遷移テスト']['指摘'] = ''; has(validate(o), '指摘-<番号> の形でない');
  o = base(); o['節']['トレーサビリティ'][1]['決まり'] = null; has(validate(o), '決まりを挙げた のとき、null は外れ');
  o = base(); o['節']['読んだ範囲']['候補'][0]['中身の濃さ'] = '濃い'; has(validate(o), '中身の濃さ: 決まった値');
});

test('CLI: 通る例は 0、外れは 1 と標準エラー、引数なしは 2', () => {
  const script = path.join(__dirname, '..', 'check-test-cases-json.js');
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'tcj-'));
  try {
    const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
    assert.equal(run(path.join(samples, 'テストケース-単体.json')).status, 0);
    const bad = path.join(tmp, 'bad.json');
    const o = base(); o['テストケース'][0]['ID'] = 'x'; fs.writeFileSync(bad, JSON.stringify(o));
    const r = run(bad);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes('形が TC-<番号> でない'));
    fs.writeFileSync(bad, '{');
    assert.equal(run(bad).status, 1);
    assert.equal(run().status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('節「今回の状態」: 消えた指摘は今回の指摘の一覧にない番号を持ってよく、増えた指摘と残った指摘は一覧にない番号を外れにする', () => {
  let o = base(); o['節']['今回の状態']['消えた指摘'] = ['指摘-9']; assert.deepEqual(validate(o), []);
  o = base(); o['節']['今回の状態']['消えた指摘'] = ['9']; has(validate(o), '消えた指摘[0]: 形が');
  o = base(); o['節']['今回の状態']['増えた指摘'] = ['指摘-9']; has(validate(o), '節.テストベースへの指摘に無い番号: 指摘-9');
  o = base(); o['節']['今回の状態']['残った指摘'] = ['指摘-8']; has(validate(o), '節.テストベースへの指摘に無い番号: 指摘-8');
});

test('節「今回の状態」の欄: 決まった値の外、件数、最大の番号、中身が変わったテストケースの列を外れにする', () => {
  let o = base(); o['節']['今回の状態']['回'] = '3 回目'; has(validate(o), '回: 決まった値');
  o = base(); o['節']['今回の状態']['調べた候補'] = '全部'; has(validate(o), '調べた候補: 決まった値');
  o = base(); o['節']['今回の状態']['仮に決めた点の件数']['今回'] = null; has(validate(o), '空の値(null)');
  o = base(); o['節']['今回の状態']['これまでに振った最大の番号'] = { TC: -1, 仮: 0 }; has(validate(o), 'TC: 0 以上の整数でない');
  o = base(); o['節']['今回の状態']['中身が変わったテストケース'] = [{ ID: 'TC-001', 作り直した列: ['確かめること'] }]; has(validate(o), '決まった値(前提条件、準備、手順、期待結果)の外');
  o = base(); o['節']['今回の状態']['中身が変わったテストケース'] = [{ ID: 'TC-077', 作り直した列: ['準備'] }]; has(validate(o), '存在しないテストケースの ID: TC-077');
  o = base(); o['節']['今回の状態']['追加したテストケース'] = ['TC-077']; has(validate(o), '存在しないテストケースの ID: TC-077');
});

test('JSON の形の外れ: 型の誤り、決まった欄の外の欄、指摘の末尾と番号を外れにする', () => {
  let o = base(); o['テストケース'][0]['手順'][0]['手順'] = 3; has(validate(o), '手順: 文字列でない');
  o = base(); o['テストケース'][0]['作った人'] = '誰か'; has(validate(o), '作った人: 決まった欄の外の欄');
  o = base(); o['節']['何かの節'] = []; has(validate(o), '何かの節: 決まった欄の外の欄');
  o = base(); o['テストケース'][0]['テスト技法'] = '境界値分析'; has(validate(o), '配列でない');
  o = base(); o['節']['テストベースへの指摘'][0]['問題'] = '句点がない'; has(validate(o), '問題: 末尾が「。」でない');
  o = base(); o['節']['テストベースへの指摘'][1]['番号'] = 1; has(validate(o), '番号が重複している: 1');
  o = base(); o['節']['テストベースへの指摘'][0]['行'] = 0; has(validate(o), '行: 1 以上の整数でない');
  o = base(); o['節']['トレーサビリティ'][1]['終了行'] = 0; has(validate(o), '終了行');
  assert.ok(validate([]).length > 0 && validate(null).length > 0, '配列と null は、全体がオブジェクトでない外れ');
});
