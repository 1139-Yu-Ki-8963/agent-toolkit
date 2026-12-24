#!/usr/bin/env node
// 目的: check-scenarios-json.js が、形のファイルの確かめ(check-shape.mjs)のあとに、形で書けない決まり(ID と番号の重複、ID と番号が JSON の中にあること、網羅の ○ と ×、識別の作り方)を外れにし、シナリオの JSON の見本(結合と総合)を通すことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../check-scenarios-json.js、../../references/シナリオの JSON の形.schema.json、受注の見本/シナリオ-結合.json、受注の見本/シナリオ-総合.json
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
const { validate, validateObject, identityOf } = createRequire(import.meta.url)('../check-scenarios-json.js');
const skill = path.join(here, '..', '..');
const script = path.join(skill, 'scripts', 'check-scenarios-json.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-scenarios-json-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const base = (stage = '結合') => JSON.parse(fs.readFileSync(path.join(skill, 'scripts', 'tests', '受注の見本', `シナリオ-${stage}.json`), 'utf8'));
const has = (errors, text) => assert.ok(errors.some((e) => e.includes(text)), `「${text}」を含む外れがない: ${JSON.stringify(errors)}`);

test('結合と総合の見本は外れなし', { skip: AJV_SKIP }, () => { assert.deepEqual(validateObject(base('結合')), []); assert.deepEqual(validateObject(base('総合')), []); });

test('形の外れ(Ajv): トップの欄、節、シナリオの欄、流れの欄、決まった値の外を、欄の場所つきで外れにする', { skip: AJV_SKIP }, () => {
  const schema = JSON.parse(fs.readFileSync(path.join(skill, 'references', 'シナリオの JSON の形.schema.json'), 'utf8'));
  assert.deepEqual(schema.required, ['工程', '業務の資料', '確かめる範囲', 'シナリオ', '節', '入力の定義', 'パスの中の値', '確定した置き場', 'テストの決めごと', '数えた流れ']);
  assert.deepEqual([...schema.properties['節'].required].sort(), Object.keys(base()['節']).sort());
  let o = base(); o['テストベース'] = ['a.md']; has(validateObject(o), '/テストベース: 形にない欄がある');
  o = base(); delete o['業務の資料']; has(validateObject(o), '/業務の資料: 必須の欄がない');
  o = base(); o['業務の資料'] = []; has(validateObject(o), '/業務の資料: 配列の要素が 1 件未満');
  o = base(); o['工程'] = '単体'; has(validateObject(o), '/工程: 値が');
  o = base(); o['シナリオ'] = []; has(validateObject(o), '/シナリオ: 配列の要素が 1 件未満');
  o = base(); o['節']['テストベースへの指摘'] = []; has(validateObject(o), '/節/テストベースへの指摘: 形にない欄がある');
  o = base(); delete o['節']['業務の資料への指摘']; has(validateObject(o), '/節/業務の資料への指摘: 必須の欄がない');
  o = base(); o['シナリオ'][0]['ID'] = 'S-1'; has(validateObject(o), '/シナリオ/0/ID: 値が正規表現');
  o = base(); o['シナリオ'][0]['種類'] = '通常'; has(validateObject(o), '/シナリオ/0/種類: 値が');
  o = base(); o['シナリオ'][0]['流れ'][0]['種類'] = 'API'; has(validateObject(o), '/シナリオ/0/流れ/0/種類: 値が');
  o = base(); o['シナリオ'][0]['流れ'] = []; has(validateObject(o), '/シナリオ/0/流れ: 配列の要素が 1 件未満');
  o = base(); delete o['シナリオ'][0]['流れ'][0]['担い手']; has(validateObject(o), '/シナリオ/0/流れ/0/担い手: 必須の欄がない');
  o = base(); o['シナリオ'][0]['流れ'][0]['担い手'] = ''; has(validateObject(o), '/シナリオ/0/流れ/0/担い手: 値が正規表現');
  o = base(); delete o['シナリオ'][0]['流れ'][0]['出典']; has(validateObject(o), '/シナリオ/0/流れ/0/出典: 必須の欄がない');
  o = base(); o['シナリオ'][0]['流れ'][0]['出典'] = [o['シナリオ'][0]['出典'][0]]; has(validateObject(o), '/シナリオ/0/流れ/0/出典: 値の型が object でない');
  o = base(); o['シナリオ'][0]['出典'] = []; has(validateObject(o), '/シナリオ/0/出典: 配列の要素が 1 件未満');
  o = base(); delete o['シナリオ'][0]['識別']; has(validateObject(o), '/シナリオ/0/識別: 必須の欄がない');
  o = base(); delete o['節']['業務の資料への指摘'][0]['引用']; has(validateObject(o), '/節/業務の資料への指摘/0/引用: 必須の欄がない');
  o = base(); o['節']['業務の資料への指摘'][0]['問題'] = '末尾に句点がない'; has(validateObject(o), '/節/業務の資料への指摘/0/問題: 値が正規表現');
  o = base(); o['シナリオ'][0]['余分'] = 1; has(validateObject(o), '/シナリオ/0/余分: 形にない欄がある');
  o = base(); delete o['節']['今回の状態']['消したシナリオ']; has(validateObject(o), '/節/今回の状態/消したシナリオ: 必須の欄がない');
  o = base(); o['節']['今回の状態']['これまでに振った最大の番号']['TC'] = 0; has(validateObject(o), '形にない欄がある');
  o = base(); o['節']['読んだ範囲']['見出しの分け方'][0]['分け方'] = '決まらない'; has(validateObject(o), '分け方: 値が');
  o = base(); o['シナリオ'][0]['業務'] = ''; has(validateObject(o), '/シナリオ/0/業務: 値が正規表現');
  o = base(); o['シナリオ'][0]['ドメイン'] = ''; assert.deepEqual(validateObject(o).filter((e) => e.includes('ドメイン')), [], 'ドメインは空の文字列を許す');
  o = base(); o['シナリオ'][0]['ドメイン'] = 3; has(validateObject(o), '/シナリオ/0/ドメイン: 値の型が string でない');
});

test('識別: 作り方と食い違う識別と、重複する識別を外れにする。流れを変えても識別は変わらない', { skip: AJV_SKIP }, () => {
  let o = base(); o['シナリオ'][0]['識別'] = '0123456789abcdef'; has(validate(o), 'シナリオ[0].識別: 識別が、名前と業務と種類から作った値');
  o = base(); o['シナリオ'][0]['流れ'][0]['名前'] = '別の名前の段'; o['シナリオ'][0]['期待する業務の結果'] = '別の結果'; assert.deepEqual(validate(o), []);
  o = base(); o['節']['仮に決めた点'][0]['識別'] = '0123456789abcdef'; has(validate(o), '節.仮に決めた点[0].識別');
  o = base(); o['節']['業務の資料への指摘'][0]['識別'] = '0123456789abcdef'; has(validate(o), '節.業務の資料への指摘[0].識別');
  o = base(); o['節']['読んだ範囲']['候補'] = [{ 番号: 1, 識別: '0123456789abcdef', 名前: '前の回の候補', 出典: [{ ファイル: 'a.md', 見出し: '1 流れ', 行の範囲: '1' }], 中身の濃さ: '一部だけ', 扱い: 'テストケースにした' }]; has(validate(o), '節.読んだ範囲.候補[0].識別');
  const sc = base()['シナリオ'][0];
  assert.equal(identityOf('シナリオ', sc), identityOf('シナリオ', JSON.parse(JSON.stringify(sc))), '同じ入力は同じ識別');
  assert.notEqual(identityOf('シナリオ', sc), identityOf('シナリオ', sc, 1), '同じ中身の 2 件目は、番号を足して分ける');
});

test('シナリオの ID の重複と、仮の番号、網羅、指摘の番号、今回の状態の参照を外れにする', { skip: AJV_SKIP }, () => {
  let o = base(); o['シナリオ'][1]['ID'] = o['シナリオ'][0]['ID']; has(validate(o), 'ID が重複している');
  o = base(); o['シナリオ'][0]['仮の番号'] = [99]; has(validate(o), '節.仮に決めた点に無い番号: 仮-99');
  o = base(); o['節']['網羅'][0]['シナリオ'] = ['SC-099']; has(validate(o), 'トップの シナリオ に無い ID');
  o = base(); o['節']['網羅'].find((r) => r['網羅'] === '×')['シナリオ'] = ['SC-001']; has(validate(o), '網羅が × なのに');
  o = base(); o['節']['網羅'].find((r) => r['網羅'] === '○')['シナリオ'] = []; has(validate(o), '網羅が ○ なのに、シナリオが空');
  o = base(); o['節']['網羅'].find((r) => r['網羅'] === '×')['確かめていない理由'] = ''; has(validate(o), '網羅が × のとき、空の値は外れ');
  o = base(); o['節']['足りない箇所'][0]['指摘'] = '指摘-99'; has(validate(o), '節.業務の資料への指摘に無い番号');
  o = base(); o['節']['今回の状態']['残った指摘'] = ['指摘-98']; has(validate(o), '節.業務の資料への指摘に無い番号');
  o = base(); o['節']['業務の資料への指摘'].push({ ...o['節']['業務の資料への指摘'][0] }); has(validate(o), '番号が重複している');
  o = base(); o['節']['今回の状態']['追加したシナリオ'] = ['SC-099']; has(validate(o), 'トップの シナリオ に無い ID');
  o = base(); o['節']['今回の状態']['指摘の状態'] = [{ 指紋: 'fileQuote/v1:' + '0'.repeat(32), 状態: '新しく出た', 番号: '指摘-99' }]; has(validate(o), '節.今回の状態.指摘の状態[0].番号');
});

test('CLI: 見本は終了コード 0、外れは 1 で理由とユーザーが次にすることを出し、読めない JSON は 1、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
  const good = path.join(skill, 'scripts', 'tests', '受注の見本', 'シナリオ-結合.json');
  const r0 = run(good);
  assert.equal(r0.status, 0);
  assert.ok(r0.stdout.startsWith('問題なし:'));
  const o = base(); o['シナリオ'][1]['ID'] = o['シナリオ'][0]['ID'];
  const bad = path.join(tmp, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify(o));
  const r1 = run(bad);
  assert.equal(r1.status, 1);
  assert.ok(r1.stderr.includes('理由: ') && r1.stderr.includes('ユーザーが次にすること: '));
  assert.equal(run(path.join(tmp, 'ない.json')).status, 1);
  assert.equal(run().status, 2);
});

test('決めごとの抜けと選べない値、数えた流れとシナリオの食い違いを外れにする', { skip: AJV_SKIP }, () => {
  let o = base(); o['テストの決めごと'].pop(); has(validateObject(o), 'テストの決めごと');
  o = base(); o['テストの決めごと'][0]['値'] = '勝手な値'; has(validateObject(o), 'テストの決めごと');
  o = base(); o['数えた流れ'][0]['シナリオ'] = o['数えた流れ'][1]['シナリオ']; has(validateObject(o), '数えた流れ');
  o = base(); o['数えた流れ'][0]['シナリオ'] = 'SC-999'; has(validateObject(o), '数えた流れ');
  o = base(); o['数えた流れ'].splice(o['数えた流れ'].findLastIndex((f) => f['数える']), 1); assert.ok(validateObject(o).length > 0, 'どの流れからも指されないシナリオが外れにならない');
  o = base(); o['数えた流れ'][0] = { ...o['数えた流れ'][0], 数える: false, 理由: '', シナリオ: '' }; has(validateObject(o), '数えた流れ');
});
