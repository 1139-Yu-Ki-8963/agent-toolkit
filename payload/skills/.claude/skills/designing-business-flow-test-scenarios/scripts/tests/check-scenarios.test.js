#!/usr/bin/env node
// 目的: check-scenarios.js が、シナリオの JSON の見本を通し、出典のファイルがない、見出しがない、行の範囲が外れ、仮に決めた点がシナリオから指されない、網羅の × の行に足りない箇所と指摘がない、のどれも外れにすることと、CLI の終了コードを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../check-scenarios.js、../../scripts/tests/受注の見本/シナリオ-結合.json、../../scripts/tests/受注の見本/業務の資料/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { validateScenarios } = require('../check-scenarios.js');

const skill = path.join(__dirname, '..', '..');
const script = path.join(skill, 'scripts', 'check-scenarios.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-scenarios-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const base = () => JSON.parse(fs.readFileSync(path.join(skill, 'scripts', 'tests', '受注の見本', 'シナリオ-結合.json'), 'utf8'));
const has = (errors, text) => assert.ok(errors.some((e) => e.includes(text)), `「${text}」を含む外れがない: ${JSON.stringify(errors)}`);

test('見本は外れなし', () => assert.deepEqual(validateScenarios(base(), skill), []));

test('シナリオが 0 件なら外れ', () => { const o = base(); o['シナリオ'] = []; has(validateScenarios(o, skill), 'シナリオ: 1 件もない'); });
test('出典がない、出典のファイルがない、見出しがない、行の範囲が外れている、形が違うものを外れにする', () => {
  let o = base(); o['シナリオ'][0]['出典'] = []; has(validateScenarios(o, skill), '出典がない');
  o = base(); o['シナリオ'][0]['出典'][0]['ファイル'] = 'scripts/tests/受注の見本/ない.md'; has(validateScenarios(o, skill), '業務の資料を読めない');
  o = base(); o['シナリオ'][0]['出典'][0]['見出し'] = '存在しない見出し'; has(validateScenarios(o, skill), 'この名前の見出しがない');
  o = base(); o['シナリオ'][0]['出典'][0]['行の範囲'] = '5-999'; has(validateScenarios(o, skill), 'ファイルの行');
  o = base(); o['シナリオ'][0]['出典'][0]['行の範囲'] = '9-5'; has(validateScenarios(o, skill), 'ファイルの行');
  o = base(); o['シナリオ'][0]['出典'][0]['行の範囲'] = 'abc'; has(validateScenarios(o, skill), '形が');
});
test('段の出典のファイル、見出し、行の範囲の誤りを外れにする', () => {
  let o = base(); o['シナリオ'][0]['流れ'][0]['出典']['ファイル'] = 'scripts/tests/受注の見本/ない.md'; has(validateScenarios(o, skill), '流れ[0].出典.ファイル');
  o = base(); o['シナリオ'][0]['流れ'][0]['出典']['見出し'] = '存在しない'; has(validateScenarios(o, skill), '流れ[0].出典.見出し');
  o = base(); o['シナリオ'][0]['流れ'][0]['出典']['行の範囲'] = '5-999'; has(validateScenarios(o, skill), '流れ[0].出典.行の範囲');
});
test('名前の重複を外れにする', () => { const o = base(); o['シナリオ'][1]['名前'] = o['シナリオ'][0]['名前']; has(validateScenarios(o, skill), '名前が重複している'); });
test('どのシナリオからも指されない仮に決めた点を外れにする', () => {
  const o = base();
  o['節']['仮に決めた点'].push({ 番号: 9, テストベースのどこが読めなかったか: 'x', 仮に決めた中身: 'y', 確かめる相手: 'z', 指摘: '' });
  has(validateScenarios(o, skill), 'どのシナリオからも指されていない');
});
test('× の行に当たる足りない箇所がないとき、または理由が指摘を持たないとき、外れにする', () => {
  let o = base(); o['節']['足りない箇所'] = []; has(validateScenarios(o, skill), '足りない箇所の行がない');
  o = base(); o['節']['網羅'].find((r) => r['網羅'] === '×')['確かめていない理由'] = '書かれていない'; has(validateScenarios(o, skill), '指摘');
});

test('CLI: 見本は終了コード 0、外れは 1、引数の誤りは 2', () => {
  const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
  const good = path.join(skill, 'scripts', 'tests', '受注の見本', 'シナリオ-結合.json');
  assert.equal(run(good, '--root', skill).status, 0);
  const o = base(); o['シナリオ'][0]['出典'] = [];
  const bad = path.join(tmp, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify(o));
  const r = run(bad, '--root', skill);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('理由: ') && r.stderr.includes('ユーザーが次にすること: '));
  assert.equal(run().status, 2);
  assert.equal(run(path.join(tmp, 'ない.json')).status, 1);
});

test('欄 業務 と ドメイン が、出典から取った値と違うと外れ。見出しがなく業務の名前を取れないファイルは、足りない箇所の行がないと外れ', () => {
  let o = base(); o['シナリオ'][0]['業務'] = '出荷'; has(validateScenarios(o, skill), '出典から取った業務の名前(受注)と違う');
  o = base(); o['シナリオ'][0]['ドメイン'] = '販売'; has(validateScenarios(o, skill), '出典から取ったドメインの名前');
  const dir = fs.mkdtempSync(path.join(tmp, 'nohead-'));
  fs.writeFileSync(path.join(dir, '見出しなし.md'), '受注の流れの文だけがある。\n担当者が登録する。\n');
  const src = { ファイル: '見出しなし.md', 見出し: '(見出しの前)', 行の範囲: '1-2' };
  o = base();
  o['業務の資料'] = ['見出しなし.md'];
  o['確定した置き場'] = [{ 情報: '承認や画面遷移の経路', 種類: '業務の資料', ファイル: '見出しなし.md', 見出し: '', 行の範囲: '1-2' }];
  o['シナリオ'] = [{ ...o['シナリオ'][0], 業務: '見出しなし', 流れ: [{ 種類: '画面', 名前: '登録の画面', 担い手: '担当者', 出典: src }], 出典: [src], 仮の番号: [] }];
  o['節']['仮に決めた点'] = []; o['節']['網羅'] = []; o['節']['足りない箇所'] = [];
  has(validateScenarios(o, dir), '業務の名前を取れないファイルなのに、足りない箇所の行がない');
  o['節']['足りない箇所'] = [{ 種類: '業務の名前', 名前: '業務の名前: 見出しなし.md', テストベースのどこに書かれていなかったか: '見出しがない', 確かめる相手: '業務の資料を書いた人', 指摘: '指摘-1' }];
  assert.deepEqual(validateScenarios(o, dir), []);
});
