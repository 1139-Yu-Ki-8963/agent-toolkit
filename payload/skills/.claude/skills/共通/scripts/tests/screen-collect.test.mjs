#!/usr/bin/env node
// 目的: screen-collect.mjs の、詳細度の計算、色の書き方の統一、スタイルシートの分類、画面が開けたかの判定、集めた要素の整え方が、決めた値を返すかを確かめる
// 引数: なし
// 読むもの: ../screen-collect.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { classifySheet, finishElements, judgeOpened, normalizeColor, normalizeColorsIn, pageScript, specificity, stateScript } from '../../../共通/scripts/screen-collect.mjs';

// 詳細度
assert.deepEqual(specificity('button'), [0, 0, 1]);
assert.deepEqual(specificity('.btn.btn-primary'), [0, 2, 0]);
assert.deepEqual(specificity('#main .list > li:hover'), [1, 2, 1]);
assert.deepEqual(specificity('input[type="text"]'), [0, 1, 1]);
assert.deepEqual(specificity('a::before'), [0, 0, 2]);
assert.deepEqual(specificity(':not(.a)'), [0, 1, 0]);
assert.deepEqual(specificity('table.list th'), [0, 1, 2]);

// 色
assert.equal(normalizeColor('rgb(26, 95, 180)'), '#1a5fb4');
assert.equal(normalizeColor('rgba(0, 0, 0, 0)'), 'rgba(0, 0, 0, 0)');
assert.equal(normalizeColor('rgba(0, 0, 0, 0.5)'), 'rgba(0, 0, 0, 0.5)');
assert.equal(normalizeColor('rgb(255 255 255 / 100%)'), '#ffffff');
assert.equal(normalizeColor('transparent'), 'transparent');
assert.equal(normalizeColorsIn('1px solid rgb(156, 163, 175)'), '1px solid #9ca3af');

// スタイルシートの分類
const ctx = { origin: 'http://127.0.0.1:3000', cssFiles: ['app/public/app.css', 'src/theme.css'] };
assert.deepEqual(classifySheet('http://127.0.0.1:3000/static/app.css', ctx), { ファイル: 'app/public/app.css', 種類: '案件の css' });
assert.deepEqual(classifySheet('http://127.0.0.1:3000/_lib/ui-kit.css', ctx), { ファイル: 'http://127.0.0.1:3000/_lib/ui-kit.css', 種類: '外の css' });
assert.deepEqual(classifySheet('https://cdn.example.com/kit.css', ctx), { ファイル: 'https://cdn.example.com/kit.css', 種類: '外の css' });
assert.deepEqual(classifySheet('(画面の中の style)', ctx), { ファイル: '(画面の中の style)', 種類: '案件の css' });
assert.deepEqual(classifySheet('(style 属性)', ctx), { ファイル: '(style 属性)', 種類: 'style 属性' });
assert.deepEqual(classifySheet('http://127.0.0.1:3000/a/b.css', { origin: ctx.origin }), { ファイル: 'a/b.css', 種類: '案件の css' });

// 画面が開けたかの判定
const ok = { 最終のパス: '/orders/search', 応答の状態: 200, パスワード欄あり: false, 見出し: '注文の検索' };
assert.equal(judgeOpened(ok, '/orders/search?x=1'), null);
assert.equal(judgeOpened(ok, '/orders/search/'), null);
assert.match(judgeOpened({ ...ok, 応答の状態: 403 }, '/orders/search'), /403/);
assert.match(judgeOpened({ ...ok, 最終のパス: '/login' }, '/orders/search'), /別の画面/);
assert.match(judgeOpened({ ...ok, パスワード欄あり: true }, '/orders/search'), /ログイン/);
assert.equal(judgeOpened({ ...ok, 最終のパス: '/login', パスワード欄あり: true }, '/login'), null);
assert.match(judgeOpened({ ...ok, 見出し: '権限がありません この画面を開く権限がありません' }, '/orders/search'), /権限/);

// 集めた要素の整え方
const field = (値, 元) => ({ 値, 元 });
const names = ['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'];
const 見た目 = Object.fromEntries(names.map((n) => [n, field(n === '背景の色' ? 'rgb(26, 95, 180)' : '0px', n === '背景の色' ? { 元: 'http://127.0.0.1:3000/_lib/ui-kit.css', セレクタ: '.btn' } : null)]));
const done = finishElements({ 要素: [{ タグ: 'button', クラス: ['btn'], 種類の属性: 'submit', 文字: '検索', 独自のタグ: false, 祖先のタグ: ['form'], 見た目 }] }, ctx);
assert.equal(done[0].見た目.背景の色.値, '#1a5fb4');
assert.equal(done[0].見た目.背景の色.css.種類, '外の css');
assert.equal(done[0].見た目.文字の色.css, null);

// ブラウザに渡す式
assert.ok(pageScript({ limit: 10 }).includes('specificity') && pageScript({ limit: 10 }).includes('collectInPage'), 'ページの中で動かす 2 つの関数が、渡す文字列に入る');
assert.ok(stateScript().includes('responseStatus'));
console.log('screen-collect.test.mjs: すべて合格');
