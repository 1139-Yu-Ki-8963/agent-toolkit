#!/usr/bin/env node
// 目的: references/語の項目.sql が、語の項目の抜けと食い違いを見つけるかを確かめる
// 引数: なし
// 読むもの: references/語の項目.sql、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { change, DECIDED, decided, ENTRY, makeStage, REQUEST } from './stage.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const opt = { skip: AJV_SKIP };
function check(data, entries = []) {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change({ 追加と変更: [REQUEST] }));
  s.put('tmp/番号と形の一覧.json', { 版: '1', 変更の番号: [1], 今の項目の番号: [], 例文の形: ['概ね', '正しい', '三割', '。'] });
  s.put('work/linter/ai-words-dict.json', { entries });
  if (data) s.put('tmp/語の項目.json', data);
  const ref = (name) => path.join(SKILL, 'references', `${name}.schema.json`);
  const tmp = (name) => path.join(s.root, 'tmp', `${name}.json`);
  // SKILL.md の step 3-2 と同じコマンドの形で、作業フォルダから実行する
  const r = spawnSync(process.execPath, [path.join(SKILL, '../共通/scripts/shared/確かめる.mjs'), path.join(SKILL, 'references/語の項目.sql'), '--形', `語=${ref('語の項目')}`, '--形', `変更=${ref('変更の内容')}`, '--形', `形一覧=${ref('番号と形の一覧')}`, '--終了', '語=5,1', '--終了', '変更=5,1', '--終了', '形一覧=5,1', `語=${tmp('語の項目')}`, `変更=${tmp('変更の内容')}`, `形一覧=${tmp('番号と形の一覧')}`], { cwd: path.join(s.root, 'work'), encoding: 'utf8' });
  const lines = (JSON.parse(r.stdout).問題 ?? []).map((p) => `${p.場所}: ${p.理由}。直し方: ${p.直し方}`);
  return { status: r.status, stderr: lines.join('\n') };
}
const group = (more = {}) => ({ 変更の番号: 1, 置き換える項目: [], 項目: [DECIDED], ...more });

test('そろっているときは 0', opt, () => {
  assert.equal(check(decided([group()])).status, 0);
  assert.equal(check(decided([group({ 置き換える項目: [1] })]), [ENTRY]).status, 0);
  assert.equal(check(decided([group(), { 変更の番号: 2, 置き換える項目: [1], 項目: [DECIDED] }]), [{ ...ENTRY, word: '別' }]).status, 0);
});
test('外れは 1 と、直し方を出す', opt, () => {
  // 1 つの結果が 2 つの外れを出すときは、間の字を問わず、両方の行が出ることを見る
  const cases = [
    [decided([]), /組が 0 件/],
    [decided([group({ 変更の番号: 9 })]), /変更の内容にも今の辞書にもない/],
    [decided([group({ 項目: [{ ...DECIDED, flagged: ['違う文'] }] })]), /「概ね正しい。」がない[\s\S]*「違う文」が、元の例文にない/],
    [decided([group({ 置き換える項目: [3] })]), /今の辞書にない/],
    [decided([group({ 項目: [{ ...DECIDED, tokens: [{ _skippable: true }] }] })]), /_skippable でない条件/],
    [decided([group({ 項目: [{ ...DECIDED, tokens: [{ surface_form: ['概ね', '大体'] }] }] })]), /「大体」が、例文の形態素にも使い方にもない/],
    [decided([group({ 項目: [{ ...DECIDED, tokens: [{ surface_form: '概ね', pos: '造語' }] }] })]), /語 の \/項目の組/],
    [decided([group({ 項目: [{ ...DECIDED, tokens: [] }] })]), /語 の \/項目の組/],
  ];
  for (const [data, pattern] of cases) {
    const r = check(data);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, pattern);
  }
  assert.match(check(decided([group(), { 変更の番号: 2, 置き換える項目: [], 項目: [DECIDED] }]), [ENTRY]).stderr, /今の項目の番号 1 の 1 件でない/);
  assert.match(check({ ...decided([group()]), 置き換え: [{ 変更の番号: 7, 今の項目の番号: 1 }] }, [ENTRY]).stderr, /の組がない/);
  assert.match(check(decided([group({ 置き換える項目: [1] })]), [{ ...ENTRY, word: '別' }]).stderr, /語が「概ね」でない/);
});
test('決まらないがあるときは 6、ファイルがないときは 5', opt, () => {
  assert.equal(check(decided([], [{ 語: '概ね', 理由: '例文が足りない' }])).status, 6);
  assert.equal(check(null).status, 5);
});
