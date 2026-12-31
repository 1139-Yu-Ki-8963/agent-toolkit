#!/usr/bin/env node
// 目的: 決まり/group-parts.sql(決まり/補った版.sql が先に読む)の、要素の部品の使いみちへの分け方(標準のタグ、ボタンの種類の属性、独自のタグ、メッセージの欄のクラス)と、同じ見た目の要素のまとめ方、回数の多い順を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../測定の事実.mjs、../決まり/補った版.sql、../決まり/group-parts.sql、assets/部品の使いみちの表.json
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { sampleInventory } from '../make-sample.mjs';
import { augment } from '../測定の事実.mjs';
import { readAsset } from '../../../共通/scripts/read-asset.mjs';

// 測った画面だけを渡して作った補った版の、画面に出た部品
const groupParts = (screens) => augment(sampleInventory(), { 測った画面: screens, 測れなかった画面: [] }, { 元: 'x', 日時: 't' }).画面の測定.画面に出た部品;
// 結果の欄の順。決まり/group-parts.sql のビュー「順」と同じ
const ROLE_ORDER = ['画面の題名', 'ボタン', '入力欄', '選択欄', 'メッセージの欄', '一覧の表', '一覧の見出しのセル', '一覧のセル', 'ページ送りのリンク'];
const ROLE_TABLE = () => readAsset('部品の使いみちの表').使いみち;
// 要素 1 つの部品の使いみち。当たらないときは null
const roleOf = (e) => groupParts([{ 画面のパス: '/', 要素: [{ ...e, 見た目: look('0px') }] }])[0]?.使いみち ?? null;

const el = (タグ, クラス = [], 種類の属性 = null, 独自のタグ = false) => ({ タグ, クラス, 種類の属性, 独自のタグ });
const look = (bg) => Object.fromEntries(['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'].map((k) => [k, { 値: k === '背景の色' ? bg : '0px', css: null }]));

test('部品の使いみちの表は、形のファイルに合い、結果の欄の順の 9 つの使いみちを 1 回ずつ持つ', { skip: AJV_SKIP }, () => {
  // 表は当てる順、欄は見せる順で並びが違うので、名前の組だけを比べる
  assert.deepEqual(ROLE_TABLE().map((r) => r.使いみち).sort(), [...ROLE_ORDER].sort());
});

test('標準のタグと独自のタグを、部品の使いみちに分ける', { skip: AJV_SKIP }, () => {
  assert.equal(roleOf(el('button')), 'ボタン');
  assert.equal(roleOf(el('input', [], 'submit')), 'ボタン');
  assert.equal(roleOf(el('input', [], 'text')), '入力欄');
  assert.equal(roleOf(el('select')), '選択欄');
  assert.equal(roleOf(el('h1')), '画面の題名');
  assert.equal(roleOf(el('div', ['message'])), 'メッセージの欄');
  assert.equal(roleOf(el('div', ['box'])), null);
  assert.equal(roleOf(el('table')), '一覧の表');
  assert.equal(roleOf(el('th')), '一覧の見出しのセル');
  assert.equal(roleOf(el('td')), '一覧のセル');
  assert.equal(roleOf(el('a', ['pager-next'])), 'ページ送りのリンク');
  assert.equal(roleOf(el('a', ['plain'])), null);
  assert.equal(roleOf(el('x-button', [], null, true)), 'ボタン');
  assert.equal(roleOf(el('x-header-cell', [], null, true)), '一覧の見出しのセル');
  assert.equal(roleOf(el('x-button', [], null, false)), null);
});

test('同じ見た目の要素を 1 件にまとめ、回数の多い順に並べ、画面のパスと css を集める', { skip: AJV_SKIP }, () => {
  const b = (bg, css) => ({ ...el('button', ['btn']), 見た目: { ...look(bg), 背景の色: { 値: bg, css } } });
  const kit = { ファイル: '/kit.css', 種類: '外の css', セレクタ: '.btn' };
  const parts = groupParts([
    { 画面のパス: '/a', 要素: [b('#111111', kit), b('#222222', null), b('#222222', null)] },
    { 画面のパス: '/b', 要素: [b('#222222', null)] },
  ]);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].使いみち, 'ボタン');
  assert.deepEqual(parts[0].見た目の種類.map((v) => [v.見た目.背景の色, v.回数]), [['#222222', 3], ['#111111', 1]]);
  assert.deepEqual(parts[0].見た目の種類[0].画面のパス, ['/a', '/b']);
  assert.deepEqual(parts[0].見た目の種類[1].決めているcss, [{ ファイル: '/kit.css', 種類: '外の css' }]);
});
