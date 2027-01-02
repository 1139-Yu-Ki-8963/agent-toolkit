#!/usr/bin/env node
// 目的: lib-change.mjs の、規則を追加する、直す、消す編集、新しい規約と並べ方の文の直し、新しい語の行、番号の振り直し、参照の置き換え、観点の対応表、全スキル共通の決まりのコードブロックの取り出し、今の文が、決めた形の全文と値になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の lib-change.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toLines, fromLines, anchorOk, ruleEnd, placementEdits, termEdit, applyEdits, renumber,
  replaceRefs, viewpointTable, commonRulesBlock, currentText, isCommonRules, termFileKey,
} from '../lib-change.mjs';

const RULES = [
  '# 規約集', '', '## 規約1:語', '', '語を読むとき。', '',
  '### 規則1-1:語の定義', '- 判定の仕方: 機械的', '', '| 用語 | 意味 |', '|---|---|', '| スキル | 指示の全体 |', '',
  '## 規約2:中身', '', '中身を書くとき。', '',
  '### 規則2-1:目的の行', '- 判定の仕方: 機械的', '- 目的の行を持つ。', '',
  '### 規則2-2:語', '- 判定の仕方: 機械的', '- 語「いろいろ」を持たない。規則「目的の行」も見る。',
];
const pos = (n, q) => ({ 行の番号: n, 引用: q });

test('anchorOk は、行の番号の行と引用が前後の空白を除いて一致するときだけ true', () => {
  assert.equal(anchorOk(RULES, pos(18, '### 規則2-1:目的の行')), true);
  assert.equal(anchorOk(RULES, pos(18, '### 規則2-2:語')), false);
  assert.equal(anchorOk(RULES, pos(99, 'x')), false);
});

test('ruleEnd は、次の見出しの前の空でない最後の行を返す', () => {
  assert.equal(ruleEnd(RULES, 17), 19);
  assert.equal(ruleEnd(RULES, 21), 23);
  assert.equal(ruleEnd(RULES, 6), 11);
});

test('規則を追加すると、位置の行の後ろに空行と規則が入り、番号を振り直すと 2-2 と 2-3 になる', () => {
  const p = { 変更の種類: '追加する', 形: '規則', 位置: pos(20, '- 目的の行を持つ。'), 新しい規約か節: 'なし', 並べ方の文の直し: 'なし' };
  const out = renumber(applyEdits(RULES, placementEdits(RULES, p, ['### 規則2-9:題名の行', '- 判定の仕方: 機械的', '- 題名の行を持つ。'])));
  assert.deepEqual(out.slice(19, 26), ['- 目的の行を持つ。', '', '### 規則2-2:題名の行', '- 判定の仕方: 機械的', '- 題名の行を持つ。', '', '### 規則2-3:語']);
});

test('規則を直すと、見出しから終わりまでが規則の文に置き換わる', () => {
  const p = { 変更の種類: '直す', 形: '規則', 位置: pos(18, '### 規則2-1:目的の行') };
  const out = applyEdits(RULES, placementEdits(RULES, p, ['### 規則2-1:目的の文', '- 判定の仕方: AI の推論']));
  assert.deepEqual(out.slice(17, 21), ['### 規則2-1:目的の文', '- 判定の仕方: AI の推論', '', '### 規則2-2:語']);
});

test('規則を消すと、規則と前の空行が消え、番号を振り直すと後ろの規則が 2-1 になる', () => {
  const p = { 変更の種類: '消す', 形: '規則', 位置: pos(18, '### 規則2-1:目的の行') };
  const out = renumber(applyEdits(RULES, placementEdits(RULES, p, 'なし')));
  assert.deepEqual(out.slice(14, 19), ['', '中身を書くとき。', '', '### 規則2-1:語', '- 判定の仕方: 機械的']);
});

test('行の形を追加する、直す、消すと、位置の 1 行の後ろに入るか、1 行が置き換わるか、消える', () => {
  const add = { 変更の種類: '追加する', 形: '行', 位置: pos(12, '| スキル | 指示の全体 |'), 新しい規約か節: 'なし', 並べ方の文の直し: 'なし' };
  assert.equal(applyEdits(RULES, placementEdits(RULES, add, ['| 成果物 | まとまり |']))[12], '| 成果物 | まとまり |');
  const fix = { 変更の種類: '直す', 形: '行', 位置: pos(12, '| スキル | 指示の全体 |') };
  assert.equal(applyEdits(RULES, placementEdits(RULES, fix, ['| スキル | 依頼の指示 |']))[11], '| スキル | 依頼の指示 |');
  const del = { 変更の種類: '消す', 形: '行', 位置: pos(12, '| スキル | 指示の全体 |') };
  assert.equal(applyEdits(RULES, placementEdits(RULES, del, 'なし')).length, RULES.length - 1);
});

test('新しい規約を追加すると、見出しと場面の文と規則が入り、並べ方の文が直り、番号を振り直すと後ろの規約の番号が上がる', () => {
  const p = {
    変更の種類: '追加する', 形: '規則', 位置: pos(12, '| スキル | 指示の全体 |'),
    新しい規約か節: { 見出し: '## 規約9:置き場', 場面の文: '置き場を決めるとき。' },
    並べ方の文の直し: { 位置: pos(5, '語を読むとき。'), 後の文: '語を読むとき(直した)。' },
  };
  const out = renumber(applyEdits(RULES, placementEdits(RULES, p, ['### 規則9-1:置き場の名前', '- 判定の仕方: 機械的'])));
  assert.equal(out[4], '語を読むとき(直した)。');
  assert.deepEqual(out.slice(12, 19), ['', '## 規約2:置き場', '', '置き場を決めるとき。', '', '### 規則2-1:置き場の名前', '- 判定の仕方: 機械的']);
  assert.ok(out.includes('## 規約3:中身'));
  assert.ok(out.includes('### 規則3-2:語'));
});

test('新しい語の行は、位置の行の直後に入る', () => {
  const out = applyEdits(RULES, [termEdit({ 行: '| 実行者 | 手順を行う AI |', 位置: pos(12, '| スキル | 指示の全体 |') })]);
  assert.equal(out[12], '| 実行者 | 手順を行う AI |');
});

test('replaceRefs と viewpointTable は、直すで観点が変わるときだけ参照を置き換える', () => {
  assert.deepEqual(viewpointTable({ 変更の種類: '直す', 観点: '目的の行', 直したあとの観点: '目的の文' }), [{ 前: '目的の行', 後: '目的の文' }]);
  assert.deepEqual(viewpointTable({ 変更の種類: '直す', 観点: '目的の行', 直したあとの観点: 'なし' }), []);
  assert.deepEqual(viewpointTable({ 変更の種類: '消す', 観点: '目的の行', 直したあとの観点: 'なし' }), []);
  assert.equal(replaceRefs('規則「目的の行」と規則「目的の行」', [{ 前: '目的の行', 後: '目的の文' }]), '規則「目的の文」と規則「目的の文」');
});

test('commonRulesBlock は、章「全スキル共通の決まり」のコードブロックの中身を返し、ないときは null', () => {
  const t = fromLines(['# 雛形', '', '## 全スキル共通の決まり', '', '写す。', '', '````markdown', '# 全スキル共通の決まり', '', '本文', '````', '', '## 雛形の本文']);
  assert.equal(commonRulesBlock(t), '# 全スキル共通の決まり\n\n本文\n');
  assert.equal(commonRulesBlock('# 雛形\n'), null);
});

test('currentText と toLines と、置き場の見分け', () => {
  assert.equal(currentText(RULES, { 変更の種類: '追加する' }), 'なし');
  assert.equal(currentText(RULES, { 変更の種類: '消す', 形: '規則', 位置: pos(22, '### 規則2-2:語') }), RULES.slice(21, 24).join('\n'));
  assert.deepEqual(toLines('a\r\nb\n'), ['a', 'b']);
  assert.equal(isCommonRules({ 置き場のファイル: '雛形', 置く規約か節: '章「全スキル共通の決まり」' }), true);
  assert.equal(termFileKey({ 置き場のファイル: '雛形の規約集' }), '雛形の規約集');
  assert.equal(termFileKey({ 置き場のファイル: '雛形' }), '規約集');
});
