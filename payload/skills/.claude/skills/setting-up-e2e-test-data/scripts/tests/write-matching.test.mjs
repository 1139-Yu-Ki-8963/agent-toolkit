#!/usr/bin/env node
// 目的: test-data.mjs の matching が、突き合わせの決定の JSON から突き合わせを作り、前の写しの承認を残し、元の JSON で片づいた提案の承認を写さず、今の中身と比べて書くか止めるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の test-data.mjs の matching
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { casesFromTable } from './fixtures-json.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-data.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-matching-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, 'matching', ...a], { encoding: 'utf8' });
// 元の JSON(注文の一覧と詳細): TC-006 の期待結果、TC-007 の準備はパスワードを字のまま書く
const CASES = casesFromTable('# 結合のテストケース\n\n| ID | 前提条件 | 準備 | 手順 | 期待結果 |\n|---|---|---|---|---|\n| TC-006 | だれ: 店員。画面: 注文の一覧(/orders)。データ: なし。 | なし | 1. 一覧を開く。 2. 見る。 | 2. 注文の一覧に「取り消し」と出る。 |\n| TC-007 | だれ: 店員。画面: 注文の一覧(/orders)。データ: なし。 | パスワード: abc123 | 1. 見る。 | 1. 出る。 |\n| TC-008 | だれ: 店長。画面: 注文の一覧(/orders)。データ: なし。 | 引き当てる数: 仮-3 | 1. 見る。 | 1. 出る。 |\n');
const PREV = {
  工程: '結合',
  行: [],
  テストケースの修正の提案: [
    { ID: 'TC-006', 元の文: '注文の一覧に「取り消し」と出る。', 直す案: '注文の一覧に「取り消し済み」と出る。', 根拠: 'docs/設計/注文.md:88', 承認: 'する' },
    { ID: 'TC-007', 元の文: 'パスワード: <パスワードの字>', 直す案: 'パスワード: <決める値: 店長のパスワード>', 根拠: '根拠', 承認: 'しない' },
    { ID: 'TC-009', 元の文: '元の JSON にない文', 直す案: '直す案', 根拠: '根拠', 承認: 'する' },
  ],
};
const DECISION = {
  行: [
    { ID: 'TC-006', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: '試し-TC-006' },
    { ID: 'TC-007', 種類: '一致', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'a|b' },
    { ID: 'TC-008', 種類: '値を決めていない', 扱い: '期待結果のまま書く', アプリの実際: 'なし', 不具合の候補: 'いいえ', つながり: 'なし', 根拠: 'テストケースが値を決めていない(仮-3)。' },
  ],
  提案: [
    { ID: 'TC-006', 元の文: '注文の一覧に「取り消し」と出る。', 直す案: '注文の一覧に「取り消し済み」と出る。', 根拠: 'docs/設計/注文.md:88' },
    { ID: 'TC-007', 元の文: 'パスワード: <パスワードの字>', 直す案: 'パスワード: <決める値: 店長のパスワード>', 根拠: '根拠' },
    { ID: 'TC-008', 元の文: '引き当てる数: 仮-3', 直す案: '引き当てる数: <決める値: 引き当てる在庫の数>', 根拠: 'テストケースが値を決めていない(仮-3)。決める値がない' },
  ],
};
const setup = (name) => {
  const e2e = path.join(tmp, name, 'e2e');
  fs.mkdirSync(path.join(e2e, 'work', '.e2e'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'work', '.e2e', '突き合わせ-結合.前.json'), JSON.stringify(PREV));
  const casesPath = path.join(tmp, name, 'テストケース-結合.json');
  fs.writeFileSync(casesPath, JSON.stringify(CASES));
  const json = path.join(tmp, name, '突き合わせの決定.json');
  fs.writeFileSync(json, JSON.stringify(DECISION));
  return { e2e, casesPath, json, target: path.join(e2e, 'cases', '結合', '突き合わせ.json') };
};

test('突き合わせがないときは書き、同じ 3 つの行の承認を残し、新しい行と直す案が変わった行の承認は「未承認」にする', () => {
  const { e2e, casesPath, json, target } = setup('a');
  const r = run(e2e, '結合', json, casesPath);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(target, 'utf8'));
  assert.equal(out.工程, '結合');
  const by = (id) => out.テストケースの修正の提案.find((x) => x.ID === id);
  assert.equal(by('TC-006').承認, 'する');
  assert.equal(by('TC-007').承認, 'しない');
  assert.equal(by('TC-008').承認, '未承認');
  assert.equal(by('TC-009'), undefined);
  assert.equal(out.行.find((x) => x.ID === 'TC-007').根拠, 'a|b');
  assert.equal(JSON.parse(r.stdout).比べた結果, 'ない');
});

test('外部の行の URL が決まったら URL の提案の承認は写さず、同じ行の値の提案の承認は残す', () => {
  const { e2e, casesPath, json, target } = setup('f');
  fs.writeFileSync(casesPath, JSON.stringify(casesFromTable('# 結合のテストケース\n\n| ID | 前提条件 | 準備 | 手順 |\n|---|---|---|---|\n| TC-008 | だれ: 店長。画面: なし(外部: 確認メール)。データ: なし。 | 引き当てる数: 仮-3。確認URL: /confirm。 | 1. 準備した確認メールのリンクを押す。 |\n')));
  const url = { ID: 'TC-008', 元の文: '準備した確認メールのリンクを押す。', 直す案: 'ブラウザのアドレス欄に「<決める値: 確認メールのリンクの URL>」を入れて開く。', 根拠: 'テストケースが画面の URL を決めていない(外部: 確認メール)。決める値がない' };
  const value = DECISION.提案[2];
  fs.writeFileSync(path.join(e2e, 'work', '.e2e', '突き合わせ-結合.前.json'), JSON.stringify({ ...PREV, テストケースの修正の提案: [{ ...url, 承認: 'する' }, { ...value, 承認: 'する' }] }));
  fs.writeFileSync(json, JSON.stringify({ ...DECISION, 提案: [url, value] }));
  const r = run(e2e, '結合', json, casesPath);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')).テストケースの修正の提案.map((x) => x.承認), ['未承認', 'する']);
});

test('元の文か直す案が変わった行の承認は「未承認」に戻し、人が書き換える欄を持たず、決まった形の外の決定は書かずに終了コード 1 で止める', () => {
  const { e2e, casesPath, json, target } = setup('d');
  const changed = { ...DECISION, 提案: DECISION.提案.map((x) => (x.ID === 'TC-006' ? { ...x, 直す案: '注文の一覧に「取消済」と出る。' } : x)) };
  fs.writeFileSync(json, JSON.stringify(changed));
  assert.equal(run(e2e, '結合', json, casesPath).status, 0);
  assert.equal(JSON.parse(fs.readFileSync(target, 'utf8')).テストケースの修正の提案.find((x) => x.ID === 'TC-006').承認, '未承認');
  // 決まった値の外の種類は、形の検査で止める
  const bad = { ...DECISION, 行: DECISION.行.map((x, i) => (i === 0 ? { ...x, 種類: '似ている' } : x)) };
  fs.writeFileSync(json, JSON.stringify(bad));
  fs.rmSync(target);
  const r = run(e2e, '結合', json, casesPath);
  assert.equal(r.status, 1);
  // 決まった値の外だというエラーが出ることを確かめるため
  assert.match(r.stderr, /決まった値/);
  assert.equal(fs.existsSync(target), false);
});

test('中身が同じなら書かず、この実行の前からあり中身が違うときは終了コード 4 で止まり、--yes か --written で書く', () => {
  const { e2e, casesPath, json, target } = setup('b');
  run(e2e, '結合', json, casesPath);
  let r = run(e2e, '結合', json, casesPath);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).書いた, false);
  fs.writeFileSync(target, '{}\n');
  r = run(e2e, '結合', json, casesPath);
  assert.equal(r.status, 4);
  assert.deepEqual(JSON.parse(r.stdout).上書きするファイル, ['cases/結合/突き合わせ.json']);
  assert.equal(fs.readFileSync(target, 'utf8'), '{}\n');
  assert.equal(run(e2e, '結合', json, casesPath, '--written').status, 0);
  fs.writeFileSync(target, '{}\n');
  assert.equal(run(e2e, '結合', json, casesPath, '--yes').status, 0);
  assert.notEqual(fs.readFileSync(target, 'utf8'), '{}\n');
});

test('前の写しを読めないときは終了コード 1 と理由の 2 行、引数の誤りと形の違う JSON は 2', () => {
  const { e2e, casesPath, json } = setup('c');
  fs.rmSync(path.join(e2e, 'work', '.e2e', '突き合わせ-結合.前.json'));
  const r = run(e2e, '結合', json, casesPath);
  assert.equal(r.status, 1);
  // 前の写しを読めないという理由の行を確かめるため
  assert.match(r.stderr, /^理由: 読めない: .*突き合わせ-結合\.前\.json$/m);
  // ユーザーが次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run(e2e, '結合').status, 2);
  fs.writeFileSync(json, '{"行":[]}');
  assert.equal(run(e2e, '結合', json, casesPath).status, 2);
});

test('画面の URL が決まった提案は、前の承認を写さず「未承認」にする', () => {
  const { e2e, casesPath, json, target } = setup('e');
  const url = { ID: 'TC-008', 元の文: '注文の一覧', 直す案: '注文の一覧(<決める値: 画面の URL>)', 根拠: 'テストケースが画面の URL を決めていない。決める値がない' };
  fs.writeFileSync(path.join(e2e, 'work', '.e2e', '突き合わせ-結合.前.json'), JSON.stringify({ ...PREV, テストケースの修正の提案: [{ ...url, 承認: 'する' }] }));
  fs.writeFileSync(json, JSON.stringify({ ...DECISION, 提案: [url] }));
  const r = run(e2e, '結合', json, casesPath);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(fs.readFileSync(target, 'utf8')).テストケースの修正の提案.find((x) => x.ID === 'TC-008').承認, '未承認');
});
