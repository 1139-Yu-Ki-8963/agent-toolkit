#!/usr/bin/env node
// 目的: check-outcomes.mjs が、根拠のない成果、材料にない根拠、書かない語、決まらない候補、0 件を見分けて、決めた終了コードで終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../check-outcomes.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { problems } from '../check-outcomes.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-outcomes.mjs');
const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-outcomes-'));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const materials = {
  対象の日: '2026-01-05',
  更新されたファイル: ['調査/差し戻し.md', '調査/人の.md', 'README'],
  ほかの人だけがコミットしたファイル: ['調査/人の.md'],
};
const TEXTS = ['/t/ほかのセッションの発言.json', '/t/実行中の会話と読めないファイルの文.json'];
const evidence = (ファイル = '調査/差し戻し.md', 成果の番号 = 'D1') => ({ 成果の番号, ファイル, 行: 1, 引用: 'a' });
const item = (change = {}) => ({ 番号: 'D1', 種類: '調べたこと', 作業した人: 'ユーザー', 次の作業を変えるか: 'はい', 文: '差し戻しの原因を調べ、欄の説明が足りないことが分かった', ...change });
const outcome = (change = {}) => ({ 成果: [item()], 根拠: [evidence()], 決まらない: [], ...change });
const withText = (文) => outcome({ 成果: [item({ 文 })] });
const found = (o, copied = []) => problems(o, materials, TEXTS, copied).join('\n');
const launch = (args, script = SCRIPT) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const runWith = (o, script) => {
  const files = [['o.json', o], ['m.json', materials]].map(([name, v]) => { const f = path.join(TMP, name); fs.writeFileSync(f, JSON.stringify(v)); return f; });
  return launch(files, script);
};

test('材料と合う結果は、外れが 0 件。一時フォルダの 2 つの文の JSON も、根拠のファイルにできる', () => {
  for (const f of ['調査/差し戻し.md', ...TEXTS]) assert.equal(found(outcome({ 根拠: [evidence(f)] })), '');
});

test('根拠がない成果、番号の重なり、ない番号、材料にないファイルを外れにする', () => {
  // 外れの文の中の、決まった語句だけを確かめる
  assert.match(found(outcome({ 根拠: [] })), /根拠が 1 件もない/);
  assert.match(found(outcome({ 成果: [item(), item()] })), /2 回ある/);
  assert.match(found(outcome({ 根拠: [evidence(), evidence(undefined, 'D2')] })), /成果の番号にない/);
  assert.match(found(outcome({ 根拠: [evidence('ない.md')] })), /当日の材料にない/);
  assert.match(found(outcome({ 決まらない: [{ 問い: '問い 1', ファイル: 'ない.md', 行: 1, 引用: 'a' }] })), /\/決まらない\/0\/ファイル/);
});

test('ほかの人だけがコミットしたファイルだけを根拠にした成果は、「ユーザー」を外れにし、「判別できない」は通す', () => {
  const 根拠 = [evidence('調査/人の.md')];
  assert.match(found(outcome({ 根拠 })), /「判別できない」にする/);
  assert.equal(found(outcome({ 根拠, 成果: [item({ 作業した人: '判別できない' })] })), '');
  assert.equal(found(outcome({ 根拠: [...根拠, evidence()] })), '');
});

test('写した文の出どころとファイルの食い違いを外れにし、ほかの人だけのファイルの文だけを根拠にした「ユーザー」も外れにする', () => {
  const copy = (出どころ, ファイル, 文 = 'a') => ({ 出どころ, ファイル, 文 });
  assert.match(found(outcome(), [copy('文字で読めないファイル', 'ない.pdf')]), /「更新されたファイル」にない/);
  assert.match(found(outcome(), [copy('文字で読めないファイル', 'なし')]), /「更新されたファイル」にない/);
  assert.match(found(outcome(), [copy('実行中の会話', '調査/人の.md')]), /「なし」でない/);
  const 根拠 = [evidence(TEXTS[1])];
  const others = [copy('文字で読めないファイル', '調査/人の.md')];
  assert.match(found(outcome({ 根拠 }), others), /「判別できない」にする/);
  assert.equal(found(outcome({ 根拠, 成果: [item({ 作業した人: '判別できない' })] }), others), '');
  assert.equal(found(outcome({ 根拠 }), [copy('実行中の会話', 'なし')]), '');
});

test('ファイル名、作業の動作の終わり、末尾の句点を外れにし、拡張子のない名前は見ない', () => {
  assert.match(found(withText('差し戻し.md を調べ、欄の説明が足りないことが分かった')), /ファイル名 差し戻し\.md/);
  for (const t of ['資料をフォルダに置きました', '資料をフォルダに置いた', '設定を更新した']) assert.match(found(withText(t)), /作業の動作で終わっている/);
  assert.match(found(withText('原因を調べ、説明の不足が分かった。')), /「。」で終わっている/);
  assert.equal(found(withText('README の役割を調べ、読む人がいないことが分かった')), '');
});

test('引数の誤りと、読めないファイルは 2', { skip: AJV_SKIP }, () => {
  assert.equal(launch([]).status, 2);
  assert.equal(launch([path.join(TMP, 'ない.json'), path.join(TMP, 'ない.json')]).status, 2);
});

test('合うは 0、外れは 1、0 件は 5、決まらない候補は 6 で、理由と次にすることを出す', { skip: AJV_SKIP }, () => {
  assert.equal(runWith(outcome()).status, 0);
  const cases = [
    [outcome({ 根拠: [] }), 1],
    [outcome({ 成果: [], 根拠: [] }), 5],
    [outcome({ 決まらない: [{ 問い: '問い 1', ファイル: '調査/差し戻し.md', 行: 1, 引用: '候補の文' }] }), 6],
  ];
  for (const [o, code] of cases) {
    const r = runWith(o);
    assert.equal(r.status, code, r.stderr);
    assert.match(r.stderr, /理由: .+\nユーザーが次にすること: .+/);
  }
});

test('当日の材料と同じフォルダの写した文も読んで確かめる', { skip: AJV_SKIP }, () => {
  const file = path.join(TMP, '実行中の会話と読めないファイルの文.json');
  fs.writeFileSync(file, JSON.stringify({ 文の一覧: [{ 出どころ: '実行中の会話', ファイル: 'a.md', 文: 'a' }] }));
  try { assert.equal(runWith(outcome()).status, 1); } finally { fs.rmSync(file); }
});

test('リンクを通ったパスで実行しても、外れを見逃さない', { skip: AJV_SKIP }, () => {
  const link = path.join(TMP, 'link.mjs');
  fs.symlinkSync(SCRIPT, link);
  assert.equal(runWith(outcome({ 根拠: [] }), link).status, 1);
});
