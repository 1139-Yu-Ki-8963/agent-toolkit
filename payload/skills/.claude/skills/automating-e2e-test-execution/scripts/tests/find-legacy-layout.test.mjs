#!/usr/bin/env node
// 目的: find-legacy-layout.mjs が、前の形の一式を見分け、定義の表 legacy のうち一式にある行だけを、表の行の順に、移す手順として出すかと、新しい形と e2e.config.ts のないフォルダを前の形にしないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の find-legacy-layout.mjs と、それが読む assets/e2e-layout.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { layout } from '../e2e-layout.mjs';
// 前の形の一式の、工程によらない記録と準備の確かめのファイルの名前は、定義 assets/e2e-layout.json の legacy の行から取る。
const OLD_RECORD = layout.legacy.find((r) => r.to === 'info/記録.md' && !r.from.includes('/') && !r.from.includes('<')).from;
const OLD_CHECK = layout.legacy.find((r) => r.to === 'lib/準備の確かめ.e2e.ts' && r.from.startsWith('tests/')).from;

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'find-legacy-layout.mjs');
// サンドボックスの中でも書けるフォルダに置くため、TMPDIR の下に一時フォルダを作る。
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'find-legacy-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// フォルダを作り、ファイル(名前が / で終わるものはフォルダ)を置く。
const make = (name, files) => {
  const dir = path.join(tmp, name);
  for (const f of files) {
    const p = path.join(dir, f);
    if (f.endsWith('/')) fs.mkdirSync(p, { recursive: true });
    else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x\n'); }
  }
  return dir;
};
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });
// 移す手順を比べるため、出力から「移す: 」の行だけを取る。
const moves = (out) => out.split('\n').filter((l) => l.startsWith('移す: '));

test('前の形の一式(例 1: 注文の一覧と詳細。準備情報.json を直下に持つ)は、一式にある行を、表の行の順に出して終了コード 1', () => {
  // 直下の 4 ファイル、名前が . で始まるファイル、表の行に当たるファイルと補助の設定ファイル、tests/ の試しのファイル、フォルダの行を並べ、出すものと出さないものの両方を持たせる。
  const dir = make('old-orders', [
    'package.json', 'package-lock.json', '.npmrc', 'e2e.config.ts', '準備情報.json', '準備情報.html', OLD_RECORD, '記録-結合.md', '結果-結合-2.md',
    'テストケースの場所-結合.txt', 'テストデータの計画-結合.md', '突き合わせ-結合.md', '仕分け-結合.md', '.env.local', 'seed.config.json', '.gitignore',
    'tools/run-e2e.mjs', 'services/order.ts', 'prep/data.ts', 'tests/fixtures.ts', 'tests/auth.setup.e2e.ts', OLD_CHECK,
    'tests/準備の確かめ-結合.e2e.ts', 'tests/結合-TC-001.e2e.ts', 'tests/試し-TC-002.e2e.ts', 'results/', 'logs/', '.e2e/', '.e2e-db/',
  ]);
  const r = run(dir);
  assert.equal(r.status, 1, r.stdout);
  assert.ok(r.stdout.startsWith('前の形の一式: '), r.stdout);
  // 期待する移す手順は、定義の表の行の順に、置き換えを埋めたパスで並べる。
  assert.deepEqual(moves(r.stdout), [
    '移す: 準備情報.json → info/準備情報.json',
    `移す: ${OLD_RECORD} → info/記録.md`,
    '移す: 記録-結合.md → cases/結合/記録.md',
    '移す: テストケースの場所-結合.txt → cases/結合/テストケースの場所.txt',
    '移す: テストデータの計画-結合.md → cases/結合/テストデータの計画.md',
    '移す: 突き合わせ-結合.md → cases/結合/突き合わせ.md',
    '移す: 仕分け-結合.md → cases/結合/仕分け.md',
    '移す: 結果-結合-2.md → cases/結合/結果-2.md',
    '移す: 準備情報.html → reports/準備情報.html',
    '移す: tools/run-e2e.mjs → lib/run-e2e.mjs',
    '移す: services/ → lib/services/',
    '移す: prep/data.ts → lib/data.ts',
    '移す: tests/fixtures.ts → lib/fixtures.ts',
    '移す: tests/auth.setup.e2e.ts → lib/auth.setup.e2e.ts',
    `移す: ${OLD_CHECK} → lib/準備の確かめ.e2e.ts`,
    '移す: tests/準備の確かめ-結合.e2e.ts → cases/結合/準備の確かめ.e2e.ts',
    '移す: tests/結合-TC-001.e2e.ts → cases/結合/結合-TC-001.e2e.ts',
    '移す: seed.config.json → lib/seed.config.json',
    '移す: .env.local → secrets/generated.env',
    '移す: results/ → work/results/',
    '移す: logs/ → work/logs/',
    '移す: .e2e/ → work/.e2e/',
    '移す: .e2e-db/ → work/.e2e-db/',
  ]);
  // 直下の 4 ファイルと、名前が . で始まるほかのファイルと、試しのファイルは、移す手順に出さない。ファイルは動かさない。
  assert.ok(!/package\.json|\.npmrc|\.gitignore|試し-/.test(moves(r.stdout).join('\n')), r.stdout);
  assert.ok(fs.existsSync(path.join(dir, '準備情報.json')) && !fs.existsSync(path.join(dir, 'info')), 'ファイルを動かした');
});

test('前の形の一式(例 2: 図書の貸し出しと返却。tools/run-e2e.mjs だけを持ち、工程が 2 つ)は、工程ごとの行を出す', () => {
  const dir = make('old-books', ['e2e.config.ts', 'tools/run-e2e.mjs', '記録-単体.md', '記録-結合.md', 'tests/単体-BK-01.e2e.ts']);
  const r = run(dir);
  assert.equal(r.status, 1, r.stdout);
  assert.deepEqual(moves(r.stdout), [
    '移す: 記録-単体.md → cases/単体/記録.md',
    '移す: 記録-結合.md → cases/結合/記録.md',
    '移す: tools/run-e2e.mjs → lib/run-e2e.mjs',
    '移す: tests/単体-BK-01.e2e.ts → cases/単体/単体-BK-01.e2e.ts',
  ]);
  // 中止の表示に写す 2 行を標準エラーに出し、移す手順に、標準出力の「移す:」の行のすべてを持つ。
  const err = r.stderr.split('\n');
  assert.equal(err[0], `理由: ${fs.realpathSync(dir)} が前の形の一式で、このスキルの置き場(info/、lib/、cases/<工程>/、secrets/、work/、reports/)と違う。`, r.stderr);
  assert.ok(err[1].startsWith('ユーザーが次にすること: 次の移す手順のとおりに、'), r.stderr);
  assert.ok(err[1].endsWith(`移す手順: ${moves(r.stdout).join('、')}`), r.stderr);
});

test('新しい形の一式と、e2e.config.ts のないフォルダは、前の形の一式でなく終了コード 0', () => {
  // 新しい形を先に見分けるかを確かめるため、info/準備情報.json と、直下の前の形のファイルの両方を持たせる。
  const now = make('new', ['e2e.config.ts', 'info/準備情報.json', '準備情報.json', 'tools/run-e2e.mjs']);
  const r = run(now);
  assert.equal(r.status, 0, r.stdout);
  assert.equal(r.stdout.trim(), '前の形の一式でない');
  // 一式の抜けはほかの段落が中止するので、e2e.config.ts のないフォルダは前の形にしない。
  const none = make('none', ['準備情報.json']);
  assert.equal(run(none).status, 0);
});

test('引数を渡すと、終了コード 2', () => {
  const r = run(tmp, 'x');
  assert.equal(r.status, 2);
  assert.ok(r.stdout.startsWith('呼び出しの誤り: '), r.stdout);
  // 中止の表示に写す 2 行を標準エラーに出す。
  assert.match(r.stderr, /^理由: 前の形の一式を見分けるスクリプトの呼び出しが誤っているか、定義を読めない\(呼び出しの誤り: /m);
  assert.match(r.stderr, /^ユーザーが次にすること: スキルのフォルダに `assets\/e2e-layout\.json` があるかを確かめ/m);
});
