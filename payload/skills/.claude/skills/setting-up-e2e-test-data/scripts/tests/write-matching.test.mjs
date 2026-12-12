#!/usr/bin/env node
// 目的: write-matching.mjs が、突き合わせの決定の JSON から突き合わせを作り、前の写しの承認とユーザーの直す案を残し、元の md で片づいた提案の承認を写さず、今の中身と比べて書くか止めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の write-matching.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-matching.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-matching-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
// 元の md(注文の一覧と詳細): TC-006 の期待結果、TC-007 の準備はパスワードを字のまま書く
const MD = '# 結合のテストケース\n\n| ID | 前提条件 | 準備 | 期待結果 |\n|---|---|---|---|\n| TC-006 | だれ: 店員。 | なし | 2. 注文の一覧に「取り消し」と出る。 |\n| TC-007 | だれ: 店員。 | パスワード: abc123 | 2. 出る。 |\n| TC-008 | だれ: 店長。 | 引き当てる数: 仮-3 | 2. 出る。 |\n';
const PREV = '# 結合の突き合わせ\n\n## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n| TC-006 | 2. 注文の一覧に「取り消し」と出る。 | 2. 注文の一覧に「取り消し済み」と出る。 | docs/設計/注文.md:88 | する |\n| TC-007 | パスワード: <パスワードの字> | パスワード: <決める値: 店員のパスワード> | 根拠 | しない |\n| TC-008 | 引き当てる数: 仮-3 | 引き当てる数: 2 | テストケースが値を決めていない(仮-3)。 | する |\n| TC-009 | 消えた行の文 | 案 | 根拠 | する |\n';
const DECISION = {
  行: [
    { ID: 'TC-006', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: '試し-TC-006' },
    { ID: 'TC-007', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'a|b' },
    { ID: 'TC-008', 種類: '値を決めていない', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'テストケースが値を決めていない(仮-3)。' },
  ],
  提案: [
    { ID: 'TC-006', 元の文: '2. 注文の一覧に「取り消し」と出る。', 直す案: '2. 注文の一覧に「取り消し済み」と出る。', 根拠: 'docs/設計/注文.md:88', 承認: '' },
    { ID: 'TC-007', 元の文: 'パスワード: <パスワードの字>', 直す案: 'パスワード: <決める値: 店長のパスワード>', 根拠: '根拠', 承認: '' },
    { ID: 'TC-008', 元の文: '引き当てる数: 仮-3', 直す案: '引き当てる数: <決める値: 引き当てる在庫の数>', 根拠: 'テストケースが値を決めていない(仮-3)。決める値がない', 承認: '' },
  ],
};
const setup = (name) => {
  const e2e = path.join(tmp, name, 'e2e');
  fs.mkdirSync(path.join(e2e, 'work', '.e2e'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'work', '.e2e', '突き合わせ-結合.前.md'), PREV);
  const md = path.join(tmp, name, 'テストケース-結合.md');
  fs.writeFileSync(md, MD);
  const json = path.join(tmp, name, '突き合わせの決定.json');
  fs.writeFileSync(json, JSON.stringify(DECISION));
  return { e2e, md, json, target: path.join(e2e, 'cases', '結合', '突き合わせ.md') };
};

test('突き合わせがないときは書き、同じ 3 つの行の承認と、ユーザーが書き直した直す案と承認を残す', () => {
  const { e2e, md, json, target } = setup('a');
  const r = run(e2e, '結合', json, md);
  assert.equal(r.status, 0, r.stderr);
  const text = fs.readFileSync(target, 'utf8');
  assert.match(text, /^# 結合の突き合わせ\n/);
  assert.match(text, /\| TC-006 \| 2\. 注文の一覧に「取り消し」と出る。 \| 2\. 注文の一覧に「取り消し済み」と出る。 \| docs\/設計\/注文\.md:88 \| する \|/);
  assert.match(text, /\| TC-007 \| パスワード: <パスワードの字> \| パスワード: <決める値: 店長のパスワード> \| 根拠 \| \|/);
  assert.match(text, /\| TC-008 \| 引き当てる数: 仮-3 \| 引き当てる数: 2 \| テストケースが値を決めていない\(仮-3\)。決める値がない \| する \|/);
  assert.match(text, /\| a\\\|b \|/);
  assert.doesNotMatch(text, /TC-009/);
  assert.equal(JSON.parse(r.stdout).比べた結果, 'ない');
});

test('中身が同じなら書かず、この実行の前からあり中身が違うときは終了コード 3 で止まり、--yes か --written で書く', () => {
  const { e2e, md, json, target } = setup('b');
  run(e2e, '結合', json, md);
  let r = run(e2e, '結合', json, md);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).書いた, false);
  fs.writeFileSync(target, '前の突き合わせ\n');
  r = run(e2e, '結合', json, md);
  assert.equal(r.status, 3);
  assert.deepEqual(JSON.parse(r.stdout).上書きするファイル, ['cases/結合/突き合わせ.md']);
  assert.equal(fs.readFileSync(target, 'utf8'), '前の突き合わせ\n');
  assert.equal(run(e2e, '結合', json, md, '--written').status, 0);
  fs.writeFileSync(target, '前の突き合わせ\n');
  assert.equal(run(e2e, '結合', json, md, '--yes').status, 0);
  assert.notEqual(fs.readFileSync(target, 'utf8'), '前の突き合わせ\n');
});

test('前の写しを読めないときは終了コード 1 と理由の 2 行、引数の誤りと形の違う JSON は 2', () => {
  const { e2e, md, json } = setup('c');
  fs.rmSync(path.join(e2e, 'work', '.e2e', '突き合わせ-結合.前.md'));
  const r = run(e2e, '結合', json, md);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*突き合わせ-結合\.前\.md を読めない$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run(e2e, '結合').status, 2);
  fs.writeFileSync(json, '{"行":[]}');
  assert.equal(run(e2e, '結合', json, md).status, 2);
});
