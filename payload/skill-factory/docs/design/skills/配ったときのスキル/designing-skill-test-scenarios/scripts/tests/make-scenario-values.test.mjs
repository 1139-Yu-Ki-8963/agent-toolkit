#!/usr/bin/env node
// 目的: make-scenario-values.mjs が、通す phase と終わり方を作り、正常系、最終出力まで、中止(中止の step の番号の順)、2 回実行の順に流す順とシナリオの番号と実施する範囲を付け、実施する範囲ごとの件数(番号の一覧のときは 4 つ目の行も)を数えることと、中止の step の番号が食い違うシナリオがあるときに、中止の 2 行と終了コード 1 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-scenario-values.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-scenario-values-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const STOP = (s) => `中止の表示の step の番号が ${s} である。`;
const rows = [
  { 番号: '2', phase: '1、4', 期待する結果: '比べる' },
  { 番号: '3', phase: '2', 期待する結果: 'x' },
  { 番号: '4', phase: 'なし', 期待する結果: STOP('10-1') },
  { 番号: '5', phase: 'なし', 期待する結果: STOP('3-2') },
  { 番号: '6', phase: '3', 期待する結果: 'y' },
  { 番号: '7', phase: 'なし', 期待する結果: 'z' },
];
const scn = (cases, n = '1') => ({ 含むケース: cases, 前提の状況: 'なし', 依頼の文: cases.join(), 回答: 'なし', 実行の回数: n });
let k = 0;
const run = (scenarios, selected = 'すべて', table = rows) => {
  const d = path.join(tmp, `case-${++k}`);
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, '読んだテスト計画書.json'), JSON.stringify({ スキルを流して確かめる行: table, 最初に流すケース: '2' }));
  fs.writeFileSync(path.join(d, '実施するケースの番号.json'), JSON.stringify({ 実施するスキルを流して確かめるケースの番号: selected }));
  fs.writeFileSync(path.join(d, 'シナリオの一覧.json'), JSON.stringify({ シナリオの一覧: scenarios }));
  const r = spawnSync(process.execPath, [path.join(here, '..', 'make-scenario-values.mjs'), d], { encoding: 'utf8' });
  return { r, out: () => JSON.parse(fs.readFileSync(path.join(d, 'シナリオの表の値.json'), 'utf8')) };
};

test('列を作り、種類の順に流す順を振り、範囲ごとの件数を数える', () => {
  const { r, out } = run([scn(['7'], '2'), scn(['4']), scn(['5']), scn(['3', '6']), scn(['2'])], ['5']);
  assert.equal(r.status, 0, r.stderr);
  const o = out();
  assert.deepEqual(o['シナリオ'].map((s) => [s['シナリオの番号'], s['含むケース'].join('、'), s['通す phase'], s['終わり方'], s['実施する範囲']]), [
    ['S1', '2', '1、4', '最終出力まで', '正常系だけ'],
    ['S2', '3、6', '2、3', '最終出力まで', '1 回の実行で終わるすべて'],
    ['S3', '5', 'なし', 'step 3-2 で中止', '1 回の実行で終わるすべて'],
    ['S4', '4', 'なし', 'step 10-1 で中止', '1 回の実行で終わるすべて'],
    ['S5', '7', 'なし', '最終出力まで', '全件'],
  ]);
  assert.deepEqual(o['実施する範囲ごとの件数'], [
    { 範囲: '正常系だけ', シナリオ数: 1, 実行の回数の和: 1 },
    { 範囲: '1 回の実行で終わるすべて', シナリオ数: 4, 実行の回数の和: 4 },
    { 範囲: '全件', シナリオ数: 5, 実行の回数の和: 6 },
    { 範囲: '実施するケースの番号 5 で実施する', シナリオ数: 2, 実行の回数の和: 2 },
  ]);
});

test('中止の step の番号が食い違うシナリオがあるときは中止', () => {
  const table = [...rows, { 番号: '8', phase: 'なし', 期待する結果: STOP('3-2') + STOP('2-1') }];
  const { r } = run([scn(['2']), scn(['4', '5', '8'])], 'すべて', table);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: 期待する結果の中止の step の番号が食い違うシナリオがある(ケース 4、5、8: 2-1、3-2、10-1)。\nユーザーが次にすること: designing-skill-test-cases でテスト計画書を作り直してから、もう一度実行する。\n');
});

test('引数がないときは 2', () => assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'make-scenario-values.mjs')]).status, 2));
