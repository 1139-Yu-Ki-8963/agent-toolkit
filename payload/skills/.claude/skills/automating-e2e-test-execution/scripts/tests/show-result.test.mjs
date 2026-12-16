#!/usr/bin/env node
// 目的: show-result.mjs が、incomplete で未完了の表示を、end で進め役の値と結果のファイルと突き合わせから終わりの条件の結果の表示を出すことと、要る値がないときと数えられないときに「理由: 」「ユーザーが次にすること: 」の 2 行で中止することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-result.mjs と count-result-values.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-result.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-result-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const RESULT = '# 結合の結果\n\n- テストケース: /docs/テストケース-結合.md\n\n| ID | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|\n'
  + '| TC-001 | 合格 | 期待結果のとおり | 2026-12-05 | AI | x |\n| TC-003 | 不合格(アプリの不具合の候補) | 受付のまま | 2026-12-05 | AI | x |\n| TC-007 | 保留(テストケースの修正の提案がある) | 期待結果のとおり | 2026-12-05 | AI | x |\n';
const MATCH = '# 突き合わせ\n\n## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n'
  + '| TC-007 | 取り消し | <決める値: 状態> | 判定が割れたまま(判定者 1: はい、判定者 2: いいえ、判定者 3: 数えない)。src/a.ts:3 | |\n| TC-008 | 一覧 | 一覧(/list) | テストケースが画面の URL を決めていない | しない |\n';
const make = (values, withResult = true) => {
  const root = fs.mkdtempSync(path.join(base, 'case-'));
  const e2e = path.join(root, 'app', 'e2e');
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });
  fs.mkdirSync(tmp);
  if (withResult) fs.writeFileSync(path.join(e2e, 'cases', '結合', '結果-2.md'), RESULT);
  fs.writeFileSync(path.join(e2e, 'cases', '結合', '突き合わせ.md'), MATCH);
  fs.writeFileSync(path.join(tmp, '進め役の値.json'), JSON.stringify({ 'e2e のフォルダ': e2e, 工程: '結合', 結果のファイルのパス: 'cases/結合/結果-2.md', レポートのパス: 'reports/結果-結合-2.html', ...values }));
  return { tmp, e2e };
};
const ENDS = { 準備の検査の結果: ['違反の行', '準備の検査 pins: 終了コード 0', '準備の検査 URL で開く: 終了コード 0'], 終わりの条件のコマンドの結果: ['終わりの条件 all-1 の report: 終了コード 0', '終わりの条件 試しのファイルの置き場: 終了コード 0'] };

test('incomplete は、行ごとに 1 行と、ユーザーが次にすることの行を出す', () => {
  const r = run('incomplete', 'BK-11: 館長', 'BK-12: 受付係');
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '未完了: automating-e2e-test-execution');
  assert.equal(lines[1], '- BK-11: テストを書かず、実行していない(呼び名「館長」に当たる利用者が secrets/users.env にも secrets/generated.env にもない)');
  assert.match(lines[2], /^- BK-12: .+「受付係」/);
  assert.match(lines[3], /^- ユーザーが次にすること: /);
});

test('incomplete は、行がないときと、形が違う行で 2 と 2 行', () => {
  let r = run('incomplete');
  assert.equal(r.status, 2);
  twoLines(r);
  r = run('incomplete', 'コロンのない行');
  assert.equal(r.status, 2);
  twoLines(r);
});

test('end は、書いたファイル、準備の検査と終わりの条件の行、結果の件数、提案、判定が割れたままの行を出す', () => {
  const { tmp, e2e } = make(ENDS);
  const r = run('end', tmp, '--set', `書いたファイルとフォルダ=["${e2e}/cases/結合/結合-TC-001.e2e.ts"]`);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '**終わりの条件の結果**');
  assert.equal(lines[1], `- 書いたファイルとフォルダ: ${e2e}/cases/結合/結合-TC-001.e2e.ts、${e2e}/cases/結合/結果-2.md、${e2e}/reports/結果-結合-2.html`);
  assert.deepEqual(lines.slice(2, 6), ['- 準備の検査 pins: 終了コード 0', '- 準備の検査 URL で開く: 終了コード 0', '- 終わりの条件 all-1 の report: 終了コード 0', '- 終わりの条件 試しのファイルの置き場: 終了コード 0']);
  assert.equal(lines[6], '- 結果の件数: 合格 1 件、不合格(アプリの不具合の候補) 1 件、保留 1 件');
  assert.equal(lines[7], `- テストケースの修正の提案: ${e2e}/cases/結合/突き合わせ.md(承認が空の行 1 件)`);
  assert.equal(lines[8], '- 判定が割れたまま: TC-007(判定者 1: はい、判定者 2: いいえ、判定者 3: 数えない)。判定者を追加しても多数が決まらないので、保留(テストケースの修正の提案がある)にした');
  assert.equal(lines.length, 9);
});

test('end は、要る値がないときと値のファイルがないときに 2、結果のファイルを数えられないときに 1 で、2 行を出す', () => {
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
});
