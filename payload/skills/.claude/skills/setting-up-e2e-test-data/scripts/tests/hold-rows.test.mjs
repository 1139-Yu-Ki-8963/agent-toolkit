#!/usr/bin/env node
// 目的: テストデータの計画の欄「保留にした行」が、形の確かめ、hold-rows.mjs、準備の検査 5(prep)、結果の表示で、保留にした行だけを外して残りの行を最後まで進めることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の check-setup-json.mjs、hold-rows.mjs、check-e2e-setup.mjs、show-prep-result.mjs、fixtures-json.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { jsonFor } from './fixtures-json.mjs';
import { validatePlan } from '../check-setup-json.mjs';

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'held-rows-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true }); fs.writeFileSync(path.join(tmp, p), s); };
const node = (script, ...a) => { const r = spawnSync(process.execPath, [path.join(here, script), ...a], { encoding: 'utf8', cwd: tmp }); return { status: r.status, out: r.stdout + r.stderr }; };

// 架空の図書館。TC-02 の利用者は追加できない。
const row = (ID) => ({ ID, 作るデータ: '本 1 冊', 作るとき: 'テストの前', 消すとき: 'テストのあと', 消し方: '本の表の行を消す', 読むデータ: '本を読む', fixture: 'book' });
const dataSpec = () => ({ 工程: '結合', 行: [row('TC-01'), row('TC-02'), row('TC-03')], 作らない理由: [], fixtureごとの作るデータ: [], 決めた経緯: ['API を選んだ'], アプリが書く表: [] });
const md = '| ID | 前提条件 |\n|---|---|\n| TC-01 | だれ: 司書。画面: 一覧(/books)。データ: 本が 1 冊ある。 |\n| TC-02 | だれ: 館長。画面: 一覧(/books)。データ: 本が 1 冊ある。 |\n| TC-03 | だれ: 司書。画面: 一覧(/books)。データ: 本が 1 冊ある。 |\n';
const report = (ids) => JSON.stringify({ run: { status: 'passed', results: ids.map((id) => ({ selected: true, kind: 'test', titlePath: [`[準備] 結合-${id}`], status: 'passed' })) } });

test('validatePlan は、欄「保留にした行」がなくても、ID と理由の組でもよい。行にない ID と空の理由は外れにする', () => {
  assert.deepEqual(validatePlan(dataSpec()), []);
  assert.deepEqual(validatePlan({ ...dataSpec(), 保留にした行: [{ ID: 'TC-02', 理由: '呼び名の対応が無い' }] }), []);
  assert.equal(validatePlan({ ...dataSpec(), 保留にした行: [{ ID: 'TC-99', 理由: 'x' }] }).length, 1);
  assert.equal(validatePlan({ ...dataSpec(), 保留にした行: [{ ID: 'TC-02', 理由: '' }] }).length, 1);
});

test('保留にした行だけが群を求められず、残りの行は求められる', () => {
  // 呼び名に当たる利用者がいる(利用者のいない行の除外とは別に、計画の欄だけで外れることを見る)
  w('secrets/users.env', ['LIBRARIAN', '司書', 'DIRECTOR', '館長'].reduce((s, v, i, a) => (i % 2 ? s : `${s}E2E_USER_${v}_ID=id-${i}\nE2E_USER_${v}_ROLE=${a[i + 1]}\nE2E_USER_${v}_PASSWORD=pw-${i}-zZ9x7\n`), ''));
  w('cases/結合/テストデータの計画.json', JSON.stringify(dataSpec()));
  w('元.json', jsonFor('元/元.json', `# 結合のテストケース\n\n${md}`));
  w('report.json', report(['TC-01', 'TC-03']));
  const args = ['prep', 'cases/結合/テストデータの計画.json', '結合', 'report.json', '元.json'];
  const before = node('check-e2e-setup.mjs', tmp, ...args);
  assert.equal(before.status, 1);
  // 保留にする前は、TC-02 のテストがないという違反が出ることを確かめるため
  assert.match(before.out, /TC-02: 「\[準備\] 結合-TC-02」のテストがない/);
  w('held.json', JSON.stringify([{ ID: 'TC-02', 理由: '準備の確かめが直しても通らない' }]));
  const held = node('hold-rows.mjs', tmp, '結合', path.join(tmp, 'held.json'));
  assert.equal(held.status, 0, held.out);
  // 保留にした ID が出力に出ることを確かめるため
  assert.match(held.out, /保留にした: TC-02/);
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'cases/結合/テストデータの計画.json'), 'utf8'));
  assert.deepEqual(saved.保留にした行, [{ ID: 'TC-02', 理由: '準備の確かめが直しても通らない' }]);
  assert.deepEqual(saved.行.map((r) => r.ID), ['TC-01', 'TC-02', 'TC-03']);
  const after = node('check-e2e-setup.mjs', tmp, ...args);
  assert.equal(after.status, 0, after.out);
  // 保留にしていない TC-03 の群が落ちると、不合格のまま
  w('report.json', report(['TC-01']));
  assert.equal(node('check-e2e-setup.mjs', tmp, ...args).status, 1);
});

test('hold-rows は、計画にない ID を断る', () => {
  w('held2.json', JSON.stringify([{ ID: 'TC-99', 理由: 'x' }]));
  const r = node('hold-rows.mjs', tmp, '結合', path.join(tmp, 'held2.json'));
  assert.equal(r.status, 2);
  // 計画の行にない ID を渡すと、理由の行が出ることを確かめるため
  assert.match(r.out, /理由: ID「TC-99」が、テストデータの計画の行にない/);
});

test('show-prep-result は、保留にした行の ID と理由を出す', () => {
  w('tmpdir/手順の進め方の値.json', JSON.stringify({ アプリのリポジトリのパス: tmp, e2e: tmp, 工程: '結合', 準備の検査のコマンドの終了コード: { checks: [{ name: 'prep', exitCode: 0 }] } }));
  const r = node('show-prep-result.mjs', path.join(tmp, 'tmpdir'));
  assert.equal(r.status, 0, r.out);
  // 準備の結果の表示に、保留にした行と理由が出ることを確かめるため
  assert.match(r.out, /- 保留にした行: TC-02\(準備の確かめが直しても通らない\)/);
});
