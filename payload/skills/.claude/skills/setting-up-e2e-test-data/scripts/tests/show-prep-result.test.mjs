#!/usr/bin/env node
// 目的: show-prep-result.mjs が、進め役の値と準備情報と突き合わせから準備の検査の結果の表示の行を出すことと、値のファイルか準備の検査の結果がないときに中止の 2 行で終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-prep-result.mjs と e2e-layout.mjs(assets/e2e-layout.json の renamed)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { layout } from '../e2e-layout.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-prep-result.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-prep-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const make = (values, matching) => {
  const root = fs.mkdtempSync(path.join(base, 'case-'));
  const tmp = path.join(root, 'tmp');
  const repo = path.join(root, 'app');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(path.join(repo, 'e2e', 'info'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'e2e', 'info', '準備情報.json'), JSON.stringify({ プロジェクトが持つ部品: [{ file: 'lib/users.mjs', template: 'lib/users.mjs の雛形', version: '1.0.0', wrote: '管理の API で足す', lastCheck: '合格' }] }));
  if (matching) {
    fs.mkdirSync(path.join(repo, 'e2e', 'cases', '結合'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'e2e', 'cases', '結合', '突き合わせ.md'), matching);
  }
  fs.writeFileSync(path.join(tmp, '進め役の値.json'), JSON.stringify({ アプリのリポジトリのパス: repo, ...values }));
  return tmp;
};
const run = (tmp, ...args) => spawnSync(process.execPath, [script, tmp, ...args], { encoding: 'utf8' });
const checks = { process: '結合', checks: [{ name: 'pins', exitCode: 0 }, { name: 'setup', exitCode: 1 }], proposals: ['承認が外れた提案: TC-003(前の承認「する」)'] };

test('頭の 3 行、権限の行、部品、提案の行と次にすることを出す', () => {
  const tmp = make({
    工程: '結合',
    書く先の比べた結果: { 'info/準備情報.json': { 結果: '違う', この実行で書いた: true }, 'package.json': { 結果: '同じ', この実行で書いた: false } },
    準備の検査のコマンドの終了コード: checks,
    利用者の確かめの結果: { usersFile: 'ある', excluded: ['除いた利用者: E2E_OLD。足りない行: E2E_USER_E2E_OLD_ROLE'], problems: [] },
    形に合わない前提条件の行: ['提案: TC-009: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でない'],
  }, '# 突き合わせ\n\n## テストケースの修正の提案\n\n| ID | 元の文 | 直す案 | 根拠 | 承認 |\n|---|---|---|---|---|\n| TC-006 | 取り消し | 取り消し済み | docs/設計/注文.md:88 | |\n');
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '準備の検査の結果');
  assert.equal(lines[1], '- 書いたファイルとフォルダ: info/準備情報.json');
  assert.equal(lines[2], '- 準備の検査: pins 0、setup 1');
  assert.match(r.stdout, /^- 権限の設定に足す 1 行: /m);
  assert.match(r.stdout, /^- プロジェクトが持つ部品: lib\/users\.mjs\(雛形 lib\/users\.mjs の雛形 1\.0\.0。/m);
  assert.match(r.stdout, /^- 除いた利用者: E2E_OLD\(/m);
  assert.match(r.stdout, /^- テストケースの修正の提案: e2e\/cases\/結合\/突き合わせ\.md\(1 件\)$/m);
  assert.match(r.stdout, /^- 提案 TC-006: 「取り消し」を「取り消し済み」にする\(根拠: docs\/設計\/注文\.md:88。承認: 空\)$/m);
  assert.match(r.stdout, /^- 承認が外れた提案: TC-003/m);
  assert.match(r.stdout, /^- 次にすること: /m);
  assert.match(r.stdout, /^- 1 本目を実行し直す: 前提条件が形に合わない行 TC-009\(/m);
  assert.doesNotMatch(r.stdout, /次に使うスキル/);
});

test('提案の表がないときも提案の行を 0 件で出し、--set の伏せ漏れを出す', () => {
  const tmp = make({ 工程: '結合', 準備の検査のコマンドの終了コード: { ...checks, proposals: [] }, 利用者の確かめの結果: { usersFile: 'ない', excluded: [], problems: [] } });
  const r = run(tmp, '--set', '伏せ漏れ=["伏せ漏れ: src/seed.ts:12"]');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^- users\.env の直し方: secrets\/users\.env がない\(/m);
  assert.match(r.stdout, /^- 伏せ漏れ: src\/seed\.ts:12$/m);
  assert.match(r.stdout, /^- テストケースの修正の提案: e2e\/cases\/結合\/突き合わせ\.md\(0 件\)$/m);
  assert.doesNotMatch(r.stdout, /次にすること/);
});

test('移す手順は、古い名前のファイルと前の形の一式で、別の括弧の行を出し、前のパスワードのファイルは前の形の一式のときだけ出す', () => {
  const [old] = layout.renamed;
  const renamedOnly = make({ 工程: '結合', 準備の検査のコマンドの終了コード: { ...checks, proposals: [] } });
  const r1 = run(renamedOnly, '--set', `前の形の一式の移す手順={"前の形の一式":"ない","古い名前のファイル":"ある","移す手順":["${old.from} を ${old.to} に移す"]}`);
  assert.equal(r1.status, 0, r1.stderr);
  assert.ok(r1.stdout.includes(`- 移す手順: ${old.from} を ${old.to} に移す(ユーザーが移す。このスキルは、古い名前のファイルを消さず、動かさない。`), r1.stdout);
  assert.doesNotMatch(r1.stdout, /前のパスワードのファイル/);
  const both = make({ 工程: '結合', 準備の検査のコマンドの終了コード: { ...checks, proposals: [] } });
  const r2 = run(both, '--set', `前の形の一式の移す手順={"前の形の一式":"ある","古い名前のファイル":"ない","移す手順":["準備情報.json を info/準備情報.json に移す"]}`);
  assert.match(r2.stdout, /^- 移す手順: 準備情報\.json を info\/準備情報\.json に移す\(ユーザーが移す。このスキルは、前の形のファイルを消さず、動かさない。/m);
  assert.match(r2.stdout, /^- 前のパスワードのファイル: /m);
});

test('値のファイルがないときと、準備の検査の結果がないときは、中止の 2 行で終了コード 2', () => {
  const none = run(fs.mkdtempSync(path.join(base, 'none-')));
  assert.equal(none.status, 2);
  assert.match(none.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  const tmp = make({ 工程: '結合' });
  assert.equal(run(tmp).status, 2);
});

test('雛形の直す提案は {file, lines} から作り、利用者のいない呼び名は決定のファイルから呼び名と ID を引く', () => {
  const tmp = make({
    工程: '結合',
    準備の検査のコマンドの終了コード: { ...checks, proposals: [] },
    利用者の確かめの結果: { usersFile: 'ある', excluded: [], problems: [] },
    雛形から書いた準備のファイルの結果: { templateNewer: [{ file: 'lib/users.mjs', lines: ['雛形が新しい: lib/users.mjs(1.0.0 → 1.1.0)', '+ export function a() {}', '+ export function b() {}', '- old()'] }] },
  });
  fs.writeFileSync(path.join(tmp, '足す利用者とデータの決定.json'), JSON.stringify({ 足す利用者: [], 足さない役割: [{ 呼び名: '北店の店員', 理由: 'テストケースがパスワードを字のまま書く呼び名' }] }));
  fs.writeFileSync(path.join(tmp, '要る利用者とデータの決定.json'), JSON.stringify({ 利用者: [{ 呼び名: '北店の店員', ID: ['TC-001', 'TC-002'] }] }));
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^- 雛形の直す提案: lib\/users\.mjs\(1\.0\.0 → 1\.1\.0\)\(このスキルは上書きしない。\+ の行を、改造を残して入れる提案: \+ 2 行、- 1 行\)$/m);
  assert.match(r.stdout, /^- 利用者のいない呼び名: 北店の店員\(テストケースがパスワードを字のまま書く呼び名。.+使うテストケースの ID: TC-001、TC-002\)$/m);
});
