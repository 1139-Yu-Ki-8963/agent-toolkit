#!/usr/bin/env node
// 目的: content-id.mjs が、頭の注釈「番号の決まり」の例と同じ内容の番号を作り、並びと重複とクラスの順に左右されず、何度付けても同じ結果になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の content-id.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addContentIds, groupId, lookId, numbered, numberMeasure, partId, valueId } from '../../../共通/scripts/content-id.mjs';

test('頭の注釈の例(架空)と同じ番号を作る', () => {
  assert.equal(partId({ タグ: 'button', 種類の属性: null, クラス: ['btn-small', 'btn'] }), 'p-65c61d77ec7a436d');
  assert.equal(partId({ タグ: 'input', 種類の属性: 'checkbox', クラス: ['agree'] }), 'p-5c96c61053e4550f');
  assert.equal(groupId(['p-65c61d77ec7a436d', 'p-5c96c61053e4550f']), 'g-11aec519909906d5');
  assert.equal(valueId('色', '#1a5fb4'), 'v-ad423486ec66a976');
});

test('クラスの並びと重複、前後の空白、並びの順に左右されない', () => {
  const a = partId({ タグ: 'div', 種類の属性: null, クラス: ['b', 'a'] });
  assert.equal(partId({ タグ: ' div ', 種類の属性: null, クラス: ['a', 'b', 'a'] }), a);
  assert.equal(groupId(['p-2', 'p-1']), groupId(['p-1', 'p-2']));
  assert.notEqual(partId({ タグ: 'div', 種類の属性: 'x', クラス: ['a', 'b'] }), a);
  assert.equal(partId({ タグ: 'div', 種類の属性: undefined, クラス: [] }), partId({ タグ: 'div', 種類の属性: null, クラス: [] }));
});

test('NFC に正規化してから作る', () => {
  assert.equal(valueId('色', 'が'), valueId('色', 'が'));
});

const sample = () => ({
  調べた範囲: { プロジェクトのフォルダ: '/p', 開始日時: '2026-01-15T09:00', ファイル: [{ パス: 'a.css', sha256: '0' }, { パス: 'a.html', sha256: '1' }] },
  値: { 色: [{ id: 'V001', 値: '#1a5fb4', 書き方: 'hex', 回数: 1, 出現: [] }] },
  部品: [{ id: 'C001', タグ: 'button', 種類の属性: null, クラス: ['btn'], 回数: 1, 出現: [], 出どころ: 'スクリプトが集めた' }, { id: 'C002', タグ: 'button', 種類の属性: null, クラス: ['btn', 'btn-small'], 回数: 1, 出現: [], 出どころ: 'スクリプトが集めた' }],
  部品のまとまり: [{ id: 'G001', タグ: 'button', 回数: 2, 変種: ['C001', 'C002'] }],
  組: [{ 部品: ['C001', 'C002'], 重なり: ['btn'] }],
  CSS変数: [{ 名前: '--a', 値: '1px', ファイル: 'a.css', セレクタ: ':root' }, { 名前: '--a', 値: '1px', ファイル: 'a.css', セレクタ: ':root' }],
  外部: { 読み込み: [{ 種類: 'CSS', 先: 'https://example.com/a.css', ファイル: 'a.html' }] },
  文書の候補: [{ パス: 'docs/a.md' }],
  保留: [{ 種類: '読めないファイル', 何が: 'a' }],
});

test('内容の番号を付け、何度付けても同じ結果になり、欄の順は id の次に内容の番号', () => {
  const once = addContentIds(sample());
  const twice = addContentIds(addContentIds(sample()));
  assert.deepEqual(twice, once);
  assert.deepEqual(Object.keys(once.部品[0]).slice(0, 2), ['id', '内容の番号']);
  assert.equal(once.調べた範囲.内容の番号の作り方, 'inventoryContent/v1');
  assert.equal(once.値.色[0].内容の番号, valueId('色', '#1a5fb4'));
  assert.equal(once.部品のまとまり[0].内容の番号, groupId(once.部品.map((p) => p.内容の番号)));
});

test('調べた範囲のファイルに番号を付け、中身の sha256 が変わっても、同じパスの内容の番号は変わらない', () => {
  const files = addContentIds(sample()).調べた範囲.ファイル;
  assert.deepEqual(files.map((f) => f.id), ['F001', 'F002']);
  // 番号は、接頭辞と 16 桁の 16 進数の形だけを受ける形のファイルに合わせる
  assert.match(files[0].内容の番号, /^f-[0-9a-f]{16}$/);
  const changed = sample();
  changed.調べた範囲.ファイル[0].sha256 = '9';
  assert.equal(addContentIds(changed).調べた範囲.ファイル[0].内容の番号, files[0].内容の番号);
});

test('見た目の種類の id は、使いみちを通した通し番号になり、内容の番号は、回数では変わらず、見た目が変わると変わる', () => {
  const look = (color) => ({ 背景の色: color, 文字の色: '#fff', 書体: 'x', 文字の大きさ: '14px', 文字の太さ: '400', 行の高さ: '20px', 内側の余白: '0px', 外側の余白: '0px', 枠線: 'none', 角の丸み: '0px' });
  const kind = (color, count) => ({ タグ: 'button', クラス: ['btn'], 種類の属性: null, 見た目: look(color), 回数: count });
  const m = { 測った画面: [], 測れなかった画面: [], 画面に出た部品: [{ 使いみち: 'ボタン', 見た目の種類: [kind('#111', 2), kind('#222', 1)] }, { 使いみち: '入力欄', 見た目の種類: [kind('#111', 1)] }] };
  const once = numberMeasure(m);
  assert.deepEqual(once.画面に出た部品.flatMap((u) => u.見た目の種類.map((k) => k.id)), ['K001', 'K002', 'K003']);
  assert.deepEqual(numberMeasure(once), once);
  const ids = once.画面に出た部品.flatMap((u) => u.見た目の種類.map((k) => k.内容の番号));
  assert.equal(new Set(ids).size, 3);
  assert.equal(ids[0], lookId('ボタン', kind('#111', 9)));
  // 番号は、接頭辞と 16 桁の 16 進数の形だけを受ける形のファイルに合わせる
  assert.match(ids[0], /^m-[0-9a-f]{16}$/);
});

test('組、CSS の変数、外の読み込み、文書の候補、保留にも、並びの順の id と内容の番号を付ける。材料が同じ 2 件は、番号を分ける', () => {
  const r = addContentIds(sample());
  assert.deepEqual([r.組[0].id, r.CSS変数[0].id, r.CSS変数[1].id, r.外部.読み込み[0].id, r.文書の候補[0].id, r.保留[0].id], ['P001', 'D001', 'D002', 'L001', 'W001', 'H001']);
  assert.notEqual(r.CSS変数[0].内容の番号, r.CSS変数[1].内容の番号);
  // 番号は、接頭辞と 16 桁の 16 進数の形だけを受ける形のファイルに合わせる
  assert.match(r.保留[0].内容の番号, /^h-[0-9a-f]{16}$/);
  const swapped = sample();
  swapped.組[0].部品.reverse();
  assert.equal(addContentIds(swapped).組[0].内容の番号, r.組[0].内容の番号, '組の 2 つの部品の順に左右されない');
});

test('前に別の項目が増えても、材料が同じ項目の内容の番号は変わらない', () => {
  const make = (names) => numbered(names.map((n) => ({ n })), 'D', 'd-', (x) => [x.n]);
  assert.equal(make(['a', 'b'])[1].内容の番号, make(['b'])[0].内容の番号);
  assert.deepEqual(make(['a', 'b']).map((x) => x.id), ['D001', 'D002']);
});
