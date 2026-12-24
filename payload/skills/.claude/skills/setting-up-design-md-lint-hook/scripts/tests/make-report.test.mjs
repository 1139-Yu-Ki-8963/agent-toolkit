#!/usr/bin/env node
// 目的: make-report.mjs が、写した規則と写せなかった規則と登録と確かめの件数を持つ報告を作ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: scripts/make-report.mjs
// 書くもの: なし
// 終了コード: 0 は全件合格、1 は不合格あり
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeReport } from '../make-report.mjs';
import { extract } from '../extract-design-tokens.mjs';
import { SAMPLE_DESIGN } from '../make-sample.mjs';

const tokens = extract(SAMPLE_DESIGN);
const plan = { ツール: [{ 名前: 'stylelint', 種類: ['css'], 規則: [] }], 入れるパッケージ: [{ 名前: 'stylelint', 版: '18.2.0' }], すでにあるパッケージ: [{ 名前: 'eslint', 版の指定: '^9.0.0', 確かめた版: '10.17.0' }], 対応外: [{ 種類: 'jsx-tsx', 理由: 'x' }] };
const verify = { 確かめた: [{ 合否: '合格' }, { 合否: '不合格' }], 飛ばした: [] };

test('写した規則と写せなかった規則を分け、理由を書く', () => {
  const m = { 規則: [{ 規則の番号: 'Colors-01', 答え: 'はい', 写し先: 'color', 根拠: 'a' }] };
  const r = makeReport(tokens, plan, m, { 変更: true }, verify);
  assert.match(r, /写した規則: 1 件\n- Colors-01 → color/);
  assert.match(r, /写せなかった規則: 1 件\n- Layout-01\(確かめる場所が「画面」/);
  assert.match(r, /hook の確かめ: 2 件中 1 件/);
  assert.match(r, /対応外の種類: jsx-tsx\(x\)/);
  assert.match(r, /eslint \^9\.0\.0\(確かめた版 10\.17\.0\)/);
});

test('答えが「いいえ」の規則は、写せなかった規則に答えと根拠を書く', () => {
  const m = { 規則: [{ 規則の番号: 'Colors-01', 答え: 'いいえ', 写し先: 'なし', 根拠: '値を限る規則に当たらない' }] };
  const r = makeReport(tokens, plan, m, { 変更: false }, verify);
  assert.match(r, /Colors-01\(答え: いいえ。値を限る規則に当たらない\)/);
  assert.match(r, /同じ登録が既にあり、変更なし/);
});

test('コードで確かめられない規則は、確かめる場所ごとに 1 行にまとめ、件数は規則の数にする', () => {
  const rule = (番号, 確かめる場所) => ({ 番号, 確かめる場所, 候補: false });
  const t = { ...tokens, 規則: [rule('Layout-01', '画面'), rule('Layout-02', '文章'), rule('Layout-03', '画面')] };
  const r = makeReport(t, plan, { 規則: [] }, { 変更: true }, verify);
  assert.match(r, /写せなかった規則: 3 件\n- Layout-01、Layout-03\(確かめる場所が「画面」で、コードでは確かめられない\)\n- Layout-02\(確かめる場所が「文章」で、コードでは確かめられない\)\n/);
});

test('候補の規則の行を、確かめる場所ごとにまとめた行より前に出す', () => {
  const t = { ...tokens, 規則: [{ 番号: 'Layout-01', 確かめる場所: '画面', 候補: false }, { 番号: 'Colors-01', 確かめる場所: 'コード', 候補: true }] };
  const r = makeReport(t, plan, { 規則: [{ 規則の番号: 'Colors-01', 答え: 'いいえ', 写し先: 'なし', 根拠: 'a' }] }, { 変更: true }, verify);
  assert.ok(r.indexOf('- Colors-01(') < r.indexOf('- Layout-01('));
});
