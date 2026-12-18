#!/usr/bin/env node
// 目的: check-scenarios-json.js が、シナリオの JSON の見本(結合と総合)を通し、トップの欄、シナリオの欄、節の欄、番号と ID の参照の誤りを外れにすることと、旧い形(トップの テストベース と テストケース、節 テストベースへの指摘)を外れにすることと、CLI の終了コードを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../check-scenarios-json.js、../../references/シナリオの JSON の形.schema.json、受注の見本/シナリオ-結合.json、受注の見本/シナリオ-総合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validate } = require('../check-scenarios-json.js');

const skill = path.join(__dirname, '..', '..');
const script = path.join(skill, 'scripts', 'check-scenarios-json.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-scenarios-json-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const base = (stage = '結合') => JSON.parse(fs.readFileSync(path.join(skill, 'scripts', 'tests', '受注の見本', `シナリオ-${stage}.json`), 'utf8'));
const has = (errors, text) => assert.ok(errors.some((e) => e.includes(text)), `「${text}」を含む外れがない: ${JSON.stringify(errors)}`);

test('結合と総合の見本は外れなし', () => { assert.deepEqual(validate(base('結合')), []); assert.deepEqual(validate(base('総合')), []); });
test('スキーマの記述が JSON として読め、トップの欄と節の名前が、検査と同じである', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(skill, 'references', 'シナリオの JSON の形.schema.json'), 'utf8'));
  assert.deepEqual(schema.required, ['工程', '業務の資料', '確かめる範囲', 'シナリオ', '節']);
  assert.deepEqual(schema.properties['節'].required, Object.keys(base()['節']));
  assert.deepEqual(Object.keys(base()), schema.required);
});
test('トップの欄は 工程、業務の資料、確かめる範囲、シナリオ、節 の 5 つで、旧い欄(テストベース、テスト環境、テストケース)は外れ', () => {
  let o = base(); o['テストベース'] = ['a.md']; has(validate(o), 'テストベース: 決まった欄の外の欄');
  o = base(); o['テストケース'] = []; has(validate(o), 'テストケース: 決まった欄の外の欄');
  o = base(); o['テスト環境'] = ''; has(validate(o), 'テスト環境: 決まった欄の外の欄');
  o = base(); delete o['業務の資料']; has(validate(o), '業務の資料: 欄がない');
  o = base(); o['業務の資料'] = []; has(validate(o), '業務の資料: 空の配列');
  o = base(); o['工程'] = '単体'; has(validate(o), '工程');
  o = base(); o['シナリオ'] = []; has(validate(o), 'シナリオ: 空の配列');
  o = base(); o['確かめる範囲'] = ''; has(validate(o), '確かめる範囲: 空の値');
});
test('節は 6 つで、旧い節(テストベースへの指摘、トレーサビリティ、テスト技法の選定、テストしない範囲、見出しの分け方)は外れ', () => {
  let o = base(); o['節']['テストベースへの指摘'] = []; has(validate(o), '節.テストベースへの指摘: 決まった欄の外の欄');
  o = base(); o['節']['トレーサビリティ'] = []; has(validate(o), '節.トレーサビリティ: 決まった欄の外の欄');
  o = base(); delete o['節']['業務の資料への指摘']; has(validate(o), '節.業務の資料への指摘: 欄がない');
  o = base(); o['節']['見出しの分け方'] = []; has(validate(o), '節.見出しの分け方: 決まった欄の外の欄');
});
test('シナリオの欄の誤り(ID の形、重複、種類、流れの種類、空の流れ、出典、仮の番号)を外れにする', () => {
  let o = base(); o['シナリオ'][0]['ID'] = 'S-1'; has(validate(o), '形が SC-<番号> でない');
  o = base(); o['シナリオ'][1]['ID'] = o['シナリオ'][0]['ID']; has(validate(o), 'ID が重複している');
  o = base(); o['シナリオ'][0]['種類'] = '通常'; has(validate(o), 'シナリオ[0].種類');
  o = base(); o['シナリオ'][0]['流れ'][0]['種類'] = 'API'; has(validate(o), '流れ[0].種類');
  o = base(); o['シナリオ'][0]['流れ'] = []; has(validate(o), 'シナリオ[0].流れ: 空の配列');
  o = base(); delete o['シナリオ'][0]['流れ'][0]['担い手']; has(validate(o), '流れ[0].担い手: 欄がない');
  o = base(); o['シナリオ'][0]['流れ'][0]['担い手'] = ''; has(validate(o), '流れ[0].担い手: 空の値');
  o = base(); delete o['シナリオ'][0]['流れ'][0]['出典']; has(validate(o), '流れ[0].出典: 欄がない');
  o = base(); o['シナリオ'][0]['流れ'][0]['出典'] = [o['シナリオ'][0]['出典'][0]]; has(validate(o), '流れ[0].出典: オブジェクトでない');
  o = base(); o['シナリオ'][0]['流れ'][0]['出典']['行の範囲'] = ''; has(validate(o), '流れ[0].出典.行の範囲: 空の値');
  o = base(); o['シナリオ'][0]['出典'] = []; has(validate(o), 'シナリオ[0].出典: 空の配列');
  o = base(); o['シナリオ'][0]['仮の番号'] = [99]; has(validate(o), '節.仮に決めた点に無い番号: 仮-99');
  o = base(); delete o['シナリオ'][0]['担い手']; has(validate(o), 'シナリオ[0].担い手: 欄がない');
  o = base(); o['シナリオ'][0]['余分'] = 1; has(validate(o), '決まった欄の外の欄');
});
test('網羅は、シナリオの ID がトップにあること、○ と × と理由の組み合わせ、旧い欄 テストケース の外れを確かめる', () => {
  let o = base(); o['節']['網羅'][0]['シナリオ'] = ['SC-099']; has(validate(o), 'トップの シナリオ に無い ID');
  o = base(); o['節']['網羅'].find((r) => r['網羅'] === '×')['シナリオ'] = ['SC-001']; has(validate(o), '網羅が × なのに');
  o = base(); o['節']['網羅'].find((r) => r['網羅'] === '○')['シナリオ'] = []; has(validate(o), '網羅が ○ なのに、シナリオが空');
  o = base(); o['節']['網羅'].find((r) => r['網羅'] === '×')['確かめていない理由'] = ''; has(validate(o), '網羅が × のとき、空の値は外れ');
  o = base(); o['節']['網羅'][0]['テストケース'] = []; has(validate(o), 'テストケース: 決まった欄の外の欄');
  o = base(); o['節']['網羅'][0]['種類'] = '境界の値'; has(validate(o), '決まった値');
});
test('指摘の番号の参照は、節 業務の資料への指摘 にあるときだけ通る', () => {
  let o = base(); o['節']['足りない箇所'][0]['指摘'] = '指摘-99'; has(validate(o), '節.業務の資料への指摘に無い番号');
  o = base(); o['節']['今回の状態']['残った指摘'] = ['指摘-98']; has(validate(o), '節.業務の資料への指摘に無い番号');
  o = base(); o['節']['業務の資料への指摘'][0]['問題'] = '末尾に句点がない'; has(validate(o), '末尾が「。」でない');
  o = base(); o['節']['業務の資料への指摘'].push({ ...o['節']['業務の資料への指摘'][0] }); has(validate(o), '番号が重複している');
});
test('今回の状態は、追加したシナリオ、消したシナリオ、これまでに振った最大の番号(SC、仮)を持ち、旧い欄(テストケースの欄、TC)は外れ', () => {
  let o = base(); o['節']['今回の状態']['追加したシナリオ'] = ['SC-099']; has(validate(o), 'トップの シナリオ に無い ID');
  o = base(); o['節']['今回の状態']['追加したテストケース'] = []; has(validate(o), '追加したテストケース: 決まった欄の外の欄');
  o = base(); delete o['節']['今回の状態']['消したシナリオ']; has(validate(o), '消したシナリオ: 欄がない');
  o = base(); o['節']['今回の状態']['これまでに振った最大の番号']['TC'] = 0; has(validate(o), 'TC: 決まった欄の外の欄');
  o = base(); o['節']['今回の状態']['これまでに振った最大の番号']['SC'] = -1; has(validate(o), 'SC');
});
test('読んだ範囲は、ファイル、候補、見出しの分け方を持つ', () => {
  let o = base(); delete o['節']['読んだ範囲']['見出しの分け方']; has(validate(o), '読んだ範囲.見出しの分け方: 欄がない');
  o = base(); o['節']['読んだ範囲']['見出しの分け方'][0]['分け方'] = '決まらない'; has(validate(o), '分け方');
});
test('CLI: 見本は終了コード 0、外れは 1 で理由とユーザーが次にすることを出し、読めない JSON は 1、引数の誤りは 2', () => {
  const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
  const good = path.join(skill, 'scripts', 'tests', '受注の見本', 'シナリオ-結合.json');
  const r0 = run(good);
  assert.equal(r0.status, 0);
  assert.ok(r0.stdout.startsWith('問題なし:'));
  const o = base(); o['シナリオ'][0]['ID'] = 'x';
  const bad = path.join(tmp, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify(o));
  const r1 = run(bad);
  assert.equal(r1.status, 1);
  assert.ok(r1.stderr.includes('理由: ') && r1.stderr.includes('ユーザーが次にすること: '));
  assert.equal(run(path.join(tmp, 'ない.json')).status, 1);
  assert.equal(run().status, 2);
});

test('シナリオ 1 件の欄は 業務 と ドメイン を持ち、業務は空を許さず、ドメインは空の文字列を許し、スキーマも同じ欄を持つ', () => {
  assert.equal(base()['シナリオ'][0]['業務'], '受注');
  assert.equal(base()['シナリオ'][0]['ドメイン'], '');
  let o = base(); delete o['シナリオ'][0]['業務']; has(validate(o), '業務: 欄がない');
  o = base(); delete o['シナリオ'][0]['ドメイン']; has(validate(o), 'ドメイン: 欄がない');
  o = base(); o['シナリオ'][0]['業務'] = ''; has(validate(o), '業務: 空の値');
  o = base(); o['シナリオ'][0]['ドメイン'] = '販売'; assert.deepEqual(validate(o), []);
  o = base(); o['シナリオ'][0]['ドメイン'] = 3; has(validate(o), 'ドメイン: 文字列でない');
  const schema = JSON.parse(fs.readFileSync(path.join(skill, 'references', 'シナリオの JSON の形.schema.json'), 'utf8'));
  const sc = schema['$defs']['シナリオ'];
  assert.ok(sc.required.includes('業務') && sc.required.includes('ドメイン'));
  assert.deepEqual(Object.keys(sc.properties).sort(), Object.keys(base()['シナリオ'][0]).sort());
});
