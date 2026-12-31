#!/usr/bin/env node
// 目的: show-result.mjs が、end で、手順の進め方の値と結果入りのテストケースの JSON と突き合わせとテストデータの計画から、終わりの条件の結果の表示(保留にした行の ID と理由を含む)を出すことと、要る値がないときと数えられないときに「理由: 」「ユーザーが次にすること: 」の 2 行で中止することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-result.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'e2e-write.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-result-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
// 中止のときの「理由: 」と「ユーザーが次にすること: 」の連続する 2 行を見分ける
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
// 結果入りのテストケースの JSON の見本(行の結果の欄だけを持つ。件数を数えるスクリプトは、欄「ID」と欄「結果」の欄「結果」だけを読む)。
const RESULT = JSON.stringify({ 工程: '結合', テストケース: [{ ID: 'TC-001', 結果: { 結果: '合格' } }, { ID: 'TC-003', 結果: { 結果: '不合格' } }, { ID: 'TC-007', 結果: { 結果: '保留' } }] });
const MATCH = JSON.stringify({ 工程: '結合', 行: [], テストケースの修正の提案: [
  { ID: 'TC-007', 元の文: '取り消し', 直す案: '<決める値: 状態>', 根拠: '判定が割れたまま(判定者 1: はい、判定者 2: いいえ、判定者 3: 数えない)。src/a.ts:3', 承認: '未承認' },
  { ID: 'TC-008', 元の文: '一覧', 直す案: '一覧(/list)', 根拠: 'テストケースが画面の URL を決めていない', 承認: 'しない' },
] });
const make = (values, withResult = true) => {
  const root = fs.mkdtempSync(path.join(base, 'case-'));
  const e2e = path.join(root, 'app', 'e2e');
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });
  fs.mkdirSync(tmp);
  if (withResult) fs.writeFileSync(path.join(e2e, 'cases', '結合', 'テストケース-結果-1.json'), RESULT);
  fs.writeFileSync(path.join(e2e, 'cases', '結合', '突き合わせ.json'), MATCH);
  fs.writeFileSync(path.join(tmp, '手順の進め方の値.json'), JSON.stringify({ 'e2e のフォルダ': e2e, 工程: '結合', '結果の JSON のパス': 'cases/結合/テストケース-結果-1.json', テスト仕様書のパス: 'reports/テスト仕様書-結合-1.html', ...values }));
  return { tmp, e2e };
};
const ENDS = { 準備の検査の結果: ['違反の行', '準備の検査 pins: 終了コード 0', '準備の検査 URL で開く: 終了コード 0'], 終わりの条件のコマンドの結果: ['終わりの条件 all-1 の report: 終了コード 0', '終わりの条件 試しのファイルの置き場: 終了コード 0'] };

test('end は、書いたファイル、準備の検査と終わりの条件の行、結果の件数、提案、判定が割れたままの行を出す', () => {
  const { tmp, e2e } = make(ENDS);
  const r = run('end', tmp, '--set', `書いたファイルとフォルダ=["${e2e}/cases/結合/結合-TC-001.e2e.ts"]`);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '**終わりの条件の結果**');
  assert.equal(lines[1], `- 書いたファイルとフォルダ: ${e2e}/cases/結合/結合-TC-001.e2e.ts、${e2e}/cases/結合/テストケース-結果-1.json、${e2e}/reports/テスト仕様書-結合-1.html`);
  assert.deepEqual(lines.slice(2, 6), ['- 準備の検査 pins: 終了コード 0', '- 準備の検査 URL で開く: 終了コード 0', '- 終わりの条件 all-1 の report: 終了コード 0', '- 終わりの条件 試しのファイルの置き場: 終了コード 0']);
  assert.equal(lines[6], '- 結果の件数: 合格 1 件、不合格(アプリの不具合の候補) 1 件、保留 1 件');
  assert.equal(lines[7], `- テストケースの修正の提案: ${e2e}/cases/結合/突き合わせ.json(承認が「未承認」の行 1 件)`);
  assert.equal(lines[8], '- 判定が割れたまま: TC-007(判定者 1: はい、判定者 2: いいえ、判定者 3: 数えない)。判定者を追加しても多数が決まらないので、保留(テストケースの修正の提案がある)にした');
  assert.equal(lines.length, 9);
});

test('end は、要る値がないときと値のファイルがないときに 2、結果入りのテストケースの JSON を数えられないときに 1 で、2 行を出す', () => {
  const missing = make({ 準備の検査の結果: ENDS.準備の検査の結果 });
  let r = run('end', missing.tmp);
  assert.equal(r.status, 2);
  twoLines(r);
  r = run('end', path.join(base, 'ない'));
  assert.equal(r.status, 2);
  twoLines(r);
  const noResult = make(ENDS, false);
  r = run('end', noResult.tmp);
  assert.equal(r.status, 1);
  twoLines(r);
  r = run('other');
  assert.equal(r.status, 2);
  // 使わなくなった引数 incomplete は、呼び出しの誤りとして 2 と 2 行で止める。
  r = run('incomplete', 'BK-11: 館長');
  assert.equal(r.status, 2);
  twoLines(r);
});

test('end は、テストデータの計画の欄「保留にした行」の ID と理由を、行ごとに出し、欄がないときは出さない', () => {
  const { tmp, e2e } = make(ENDS);
  const planFile = path.join(e2e, 'cases', '結合', 'テストデータの計画.json');
  fs.writeFileSync(planFile, JSON.stringify({ 工程: '結合', 行: [], 保留にした行: [{ ID: 'BK-11', 理由: '呼び名の対応が無い' }, { ID: 'BK-12', 理由: '事前のデータを追加できない' }] }));
  const lines = run('end', tmp).stdout.trim().split('\n');
  assert.equal(lines.filter((l) => l.startsWith('- 保留にした行: ')).length, 2);
  assert.ok(lines.includes('- 保留にした行: BK-11(理由: 呼び名の対応が無い)。実行せず、結果を保留にした'));
  assert.ok(lines.includes('- 保留にした行: BK-12(理由: 事前のデータを追加できない)。実行せず、結果を保留にした'));
  fs.writeFileSync(planFile, JSON.stringify({ 工程: '結合', 行: [] }));
  assert.ok(!run('end', tmp).stdout.includes('保留にした行'));
});
