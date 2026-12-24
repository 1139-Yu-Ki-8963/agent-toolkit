#!/usr/bin/env node
// 目的: show-prep-result.mjs が、手順の進め方の値と準備情報から準備の検査の結果の表示の行(次に使うスキルの行と、前の形の一式と古い名前のファイルの移す手順を含む)を出すことと、値のファイルか準備の検査の結果がないときに中止の 2 行で終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-prep-result.mjs と、2 つ上の assets/e2e-layout.json(scripts/e2e-layout.mjs から)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-prep-result.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-prep-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const make = (values) => {
  const root = fs.mkdtempSync(path.join(base, 'case-'));
  const tmp = path.join(root, 'tmp');
  const repo = path.join(root, 'app');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(path.join(repo, 'e2e', 'info'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'e2e', 'info', '準備情報.json'), JSON.stringify({ プロジェクトが持つ部品: [{ file: 'lib/users.mjs', template: 'lib/users.mjs の雛形', version: '1.0.0', wrote: '管理の API で追加する', lastCheck: '合格' }] }));
  fs.writeFileSync(path.join(tmp, '手順の進め方の値.json'), JSON.stringify({ アプリのリポジトリのパス: repo, ...values }));
  return tmp;
};
const run = (tmp, ...args) => spawnSync(process.execPath, [script, tmp, ...args], { encoding: 'utf8' });
const checks = { checks: [{ name: 'pins', exitCode: 0 }, { name: 'setup', exitCode: 1 }], allPassed: false };

test('頭の 3 行、部品、除いた利用者、次に使うスキルの行を出し、提案の行を出さない', () => {
  const tmp = make({
    書く先の比べた結果: { 'info/準備情報.json': { 結果: '違う', この実行で書いた: true }, 'package.json': { 結果: '同じ', この実行で書いた: false } },
    準備の検査のコマンドの終了コード: checks,
    利用者の確かめの結果: { usersFile: 'ある', excluded: ['除いた利用者: E2E_OLD。足りない行: E2E_USER_E2E_OLD_ROLE'], problems: [] },
  });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '準備の検査の結果');
  assert.equal(lines[1], '- 書いたファイルとフォルダ: info/準備情報.json');
  assert.equal(lines[2], '- 準備の検査: pins 0、setup 1');
  // プロジェクトが持つ部品の行が、雛形の版つきで出ることを確かめるため
  assert.match(r.stdout, /^- プロジェクトが持つ部品: lib\/users\.mjs\(雛形 lib\/users\.mjs の雛形 1\.0\.0。/m);
  // 除いた利用者の行が出ることを確かめるため
  assert.match(r.stdout, /^- 除いた利用者: E2E_OLD\(/m);
  // 最後の行が、次に使うスキルの案内であることを確かめるため
  assert.match(lines[lines.length - 1], /^- 次に使うスキル: .*setting-up-e2e-test-data を呼ぶ/);
  // 当てはまらない見出しの行が出ないことを確かめるため
  assert.doesNotMatch(r.stdout, /テストケースの修正の提案|利用者のいない呼び名|移す手順/);
});

test('users.env がないときの直し方と、--set の伏せ漏れを出す', () => {
  const tmp = make({ 準備の検査のコマンドの終了コード: checks, 利用者の確かめの結果: { usersFile: 'ない', excluded: [], problems: [] } });
  const r = run(tmp, '--set', '伏せ漏れ=["伏せ漏れ: src/seed.ts:12"]');
  assert.equal(r.status, 0, r.stderr);
  // users.env の直し方の行が出ることを確かめるため
  assert.match(r.stdout, /^- users\.env の直し方: secrets\/users\.env がない\(/m);
  // 伏せ漏れの行が、見出しを重ねずに出ることを確かめるため
  assert.match(r.stdout, /^- 伏せ漏れ: src\/seed\.ts:12$/m);
});

test('前の形の一式と古い名前のファイルの移す手順を、それぞれの括弧で出し、前のパスワードのファイルの行は前の形の一式のときだけ出す', () => {
  const tmp = make({ 準備の検査のコマンドの終了コード: checks, 利用者の確かめの結果: { usersFile: 'ある', excluded: [], problems: [] } });
  const both = JSON.stringify({ 前の形の一式: 'ある', 古い名前のファイル: 'ある', 移す手順: ['準備情報.json を info/準備情報.json に移す', 'info/記録-土台.md を info/記録.json に移す'] });
  const r = run(tmp, '--set', `前の形の一式の移す手順=${both}`);
  assert.equal(r.status, 0, r.stderr);
  // 前の形の一式の移す手順の行が出ることを確かめるため
  assert.match(r.stdout, /^- 移す手順: 準備情報\.json を info\/準備情報\.json に移す\(移すときは、この行をそのまま実行者に依頼する。このスキルは、前の形のファイルを/m);
  // 古い名前のファイルの移す手順が、別の説明つきで出ることを確かめるため
  assert.match(r.stdout, /^- 移す手順: info\/記録-土台\.md を info\/記録\.json に移す\(移すときは、この行をそのまま実行者に依頼する。このスキルは、古い名前のファイルを/m);
  // 前のパスワードのファイルの行が出ることを確かめるため
  assert.match(r.stdout, /^- 前のパスワードのファイル: /m);
  const only = JSON.stringify({ 前の形の一式: 'ない', 古い名前のファイル: 'ある', 移す手順: ['lib/準備の確かめ-土台.e2e.ts を lib/準備の確かめ.e2e.ts に移す'] });
  const o = run(tmp, '--set', `前の形の一式の移す手順=${only}`);
  // 移す手順の行が 1 行だけ出ることを確かめるため
  assert.equal((o.stdout.match(/^- 移す手順: /gm) || []).length, 1);
  // 前の形の一式がないときは、前のパスワードのファイルの行が出ないことを確かめるため
  assert.doesNotMatch(o.stdout, /前のパスワードのファイル/);
});

test('値のファイルがないときと、準備の検査の結果がないときは、中止の 2 行で終了コード 2', () => {
  const none = run(fs.mkdtempSync(path.join(base, 'none-')));
  assert.equal(none.status, 2);
  // 失敗のときに、理由と次にすることの 2 行が出ることを確かめるため
  assert.match(none.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  const tmp = make({});
  assert.equal(run(tmp).status, 2);
});

test('雛形の直す提案は {file, lines} から作る', () => {
  const tmp = make({
    準備の検査のコマンドの終了コード: checks,
    利用者の確かめの結果: { usersFile: 'ある', excluded: [], problems: [] },
    雛形から書いた準備のファイルの結果: { templateNewer: [{ file: 'lib/users.mjs', lines: ['雛形が新しい: lib/users.mjs(1.0.0 → 1.1.0)', '+ export function a() {}', '+ export function b() {}', '- old()'] }] },
  });
  const r = run(tmp);
  assert.equal(r.status, 0, r.stderr);
  // 雛形の直す提案の行が、版と足し引きの行数つきで出ることを確かめるため
  assert.match(r.stdout, /^- 雛形の直す提案: lib\/users\.mjs\(1\.0\.0 → 1\.1\.0\)\(このスキルは上書きしない。\+ の行を、改造を残して入れる提案: \+ 2 行、- 1 行\)$/m);
});
