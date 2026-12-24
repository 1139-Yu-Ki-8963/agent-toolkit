#!/usr/bin/env node
// 目的: write-choice.mjs が、組ごとの答えの文のファイルから入れる候補の番号を読み、すべての組を 1 つの承認にまとめて 部品の候補の選択.json に追記し、読めない組だけの質問の文を、聞く候補が 4 件以下なら終了コード 1、5 件以上なら 5 で返すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-choice.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerPath, candidateId } from '../choice-lib.mjs';
import { collect } from '../collect-inventory.mjs';
import { writeInventory } from '../inventory-file.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 候補が count 件の一覧と、結果のフォルダと、組ごとの答えの文のファイルを作り、write-choice.mjs を流す。
const setup = (name, count) => {
  const dir = path.join(tmp, name);
  const results = path.join(dir, 'r');
  fs.mkdirSync(results, { recursive: true });
  // 候補の引用がある、プロジェクトのファイルと、その調べた結果。
  const project = path.join(dir, 'project');
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, 'a.html'), '<p>a</p>\n');
  fs.writeFileSync(path.join(project, 'a.js'), Array.from({ length: count }, (_, i) => `x${i + 1}\n`).join(''));
  // Ajv を読めない環境では、このあとの確かめを飛ばすので、調べた結果も書かない
  if (!AJV_SKIP) writeInventory(path.join(results, '画面の見た目の現状調査結果.json'), collect(project, '2026-01-15T09:00'));
  const list = path.join(dir, '確かめた部品の候補.json');
  fs.writeFileSync(list, JSON.stringify({ 候補: Array.from({ length: count }, (_, i) => {
    const c = { 番号: i + 1, 名前: `div.c${i + 1}`, ファイル: 'a.js', 行: i + 1, 引用: `x${i + 1}`, 部品と見た理由: '理由' };
    return { 識別: candidateId(c), ...c };
  }), 外した候補: [] }));
  return {
    answer: (group, text) => fs.writeFileSync(answerPath(list, group), text),
    run: () => spawnSync(process.execPath, [path.join(HERE, '..', 'write-choice.mjs'), list, results], { encoding: 'utf8' }),
    file: path.join(results, '部品の候補の選択.json'),
    saved: () => JSON.parse(fs.readFileSync(path.join(results, '部品の候補の選択.json'), 'utf8')).承認,
  };
};
const chosen = (a) => a.候補への答え.filter((x) => x.答え === '入れる').map((x) => x.名前);

test('答えの文のファイルの「1,3」から、候補 1 と 3 の承認を書く', { skip: AJV_SKIP }, () => {
  const s = setup('a', 3);
  s.answer(1, '1,3');
  const r = s.run();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 入れる候補の番号: [1, 3] });
  assert.deepEqual(chosen(s.saved().at(-1)), ['div.c1', 'div.c3']);
  assert.deepEqual(s.saved().at(-1).候補への答え.map((x) => x.答え), ['入れる', '入れない', '入れる'], '入れない候補の答えも残す');
});

test('選択肢の名前(「すべての候補を入れる」「1 件も入れない」)を読み、承認を追記する(前の承認を消さない)', { skip: AJV_SKIP }, () => {
  const s = setup('b', 3);
  for (const text of ['候補 2', 'すべての候補を入れる', '1 件も入れない']) {
    s.answer(1, text);
    assert.equal(s.run().status, 0, text);
  }
  assert.deepEqual(s.saved().map((x) => chosen(x).length), [1, 3, 0]);
});

test('12 件の候補では、2 組の答えの文を 1 つの承認にまとめ、読めない組だけの質問の文を終了コード 5 で返す', { skip: AJV_SKIP }, () => {
  const s = setup('c', 12);
  s.answer(1, '2,10');
  s.answer(2, '3');
  const bad = s.run();
  assert.equal(bad.status, 5);
  assert.deepEqual(JSON.parse(bad.stdout).質問の文の一覧.map((q) => q.組), [2]);
  assert.equal(JSON.parse(bad.stdout).聞く候補の件数, 12, '読めない組だけを出すときも、聞く候補の件数は変えない');
  assert.equal(fs.existsSync(s.file), false, '読めない組があるときは、承認を書かない');
  s.answer(2, 'すべて');
  const ok = s.run();
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(s.saved().length, 1);
  assert.deepEqual(chosen(s.saved()[0]), ['div.c2', 'div.c10', 'div.c11', 'div.c12']);
});

test('読めない答え、候補にない番号、答えの文のファイルがないときは、終了コード 1 と標準エラーの 2 行で、承認を書かない', { skip: AJV_SKIP }, () => {
  const s = setup('d', 3);
  for (const bad of [null, '一部だけ入れる', '9']) {
    if (bad !== null) s.answer(1, bad);
    const r = s.run();
    assert.equal(r.status, 1, String(bad));
    // 理由の文を直してもテストが落ちないように、2 行の形だけを見る
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
    assert.equal(fs.existsSync(s.file), false);
  }
});

test('引数が足りないときは、終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'write-choice.mjs')]).status, 2);
});
