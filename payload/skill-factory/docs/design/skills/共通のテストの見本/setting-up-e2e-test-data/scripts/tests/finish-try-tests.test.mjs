#!/usr/bin/env node
// 目的: test-data.mjs の finish-try が、全件の実行と件数の写しのあとに、試しのファイルの import のパスの頭を直して try-files に書き、cases/ から消すことと、上書きするファイルがあるときの終了コード 4 と、--write と --written と、report.json か counts.json がないときの止まり方を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の test-data.mjs の finish-try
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-data.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'finish-try-tests-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 偽の npm は、環境変数 FAKE_REPORT と FAKE_COUNTS が 1 のときだけ、report.json と counts.json を書く
const fakeNpm = path.join(tmp, 'fake-npm.mjs');
fs.writeFileSync(fakeNpm, "import fs from 'node:fs';fs.mkdirSync('work/logs',{recursive:true});fs.writeFileSync('work/logs/npm-args.txt',process.argv.slice(2).join(' '));if(process.env.FAKE_REPORT==='1'){fs.mkdirSync('work/results/try',{recursive:true});fs.writeFileSync('work/results/try/report.json','{}');}if(process.env.FAKE_COUNTS==='1'){fs.mkdirSync('work/logs',{recursive:true});fs.writeFileSync('work/logs/counts.json','{\"startedAt\":\"t\"}');}console.log('最後の行');process.exit(1);\n");
const run = (env, ...a) => spawnSync(process.execPath, [script, 'finish-try', ...a], { encoding: 'utf8', env: { ...process.env, SETTING_UP_E2E_NPM_CLI: fakeNpm, FAKE_REPORT: '1', FAKE_COUNTS: '1', ...env } });
const TRY = "import { test } from '../../lib/fixtures.ts';\nimport { userFor } from \"../../lib/users.mjs\";\n";
const MOVED = "import { test } from '../../../lib/fixtures.ts';\nimport { userFor } from \"../../../lib/users.mjs\";\n";
const setup = (name) => {
  const e2e = path.join(tmp, name, 'e2e');
  fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'cases', '結合', '試し-TC-001.e2e.ts'), TRY);
  fs.writeFileSync(path.join(e2e, 'cases', '結合', '記録.json'), '{}\n');
  return e2e;
};
const tryFile = (e2e) => path.join(e2e, 'work', '.e2e', 'try-files', '試し-結合-TC-001.e2e.ts');

test('全件を実行し、件数を写し、import のパスの頭を直して try-files に書き、cases/ の試しのファイルだけを消す', () => {
  const e2e = setup('a');
  const r = run({}, e2e, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(tryFile(e2e), 'utf8'), MOVED);
  assert.equal(fs.readFileSync(path.join(e2e, 'work', 'results', 'try', 'counts.json'), 'utf8'), '{"startedAt":"t"}');
  assert.equal(fs.existsSync(path.join(e2e, 'cases', '結合', '試し-TC-001.e2e.ts')), false);
  assert.equal(fs.existsSync(path.join(e2e, 'cases', '結合', '記録.json')), true);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out.比べた結果, [{ パス: 'work/.e2e/try-files/試し-結合-TC-001.e2e.ts', 結果: 'ない' }]);
  assert.equal(fs.readFileSync(path.join(e2e, 'work', 'logs', 'npm-args.txt'), 'utf8'), 'run e2e -- run --tag try --output work/results/try lib/ cases/結合/');
});

test('中身が同じ try-files は書かずに「同じ」とする', () => {
  const e2e = setup('b');
  fs.mkdirSync(path.dirname(tryFile(e2e)), { recursive: true });
  fs.writeFileSync(tryFile(e2e), MOVED);
  const r = run({}, e2e, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).書いた, []);
});

test('この実行の前からあり中身が違う try-files は、書かずに終了コード 4 とパスを出し、--write か --written で書く', () => {
  const e2e = setup('c');
  fs.mkdirSync(path.dirname(tryFile(e2e)), { recursive: true });
  fs.writeFileSync(tryFile(e2e), '前の実行\n');
  let r = run({}, e2e, '結合');
  assert.equal(r.status, 4);
  assert.deepEqual(JSON.parse(r.stdout).上書きするファイル, ['work/.e2e/try-files/試し-結合-TC-001.e2e.ts']);
  assert.equal(fs.readFileSync(tryFile(e2e), 'utf8'), '前の実行\n');
  assert.equal(fs.existsSync(path.join(e2e, 'cases', '結合', '試し-TC-001.e2e.ts')), true);
  r = run({ FAKE_REPORT: '0', FAKE_COUNTS: '0' }, e2e, '結合', '--write');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(tryFile(e2e), 'utf8'), MOVED);
  const e2e2 = setup('c2');
  fs.mkdirSync(path.dirname(tryFile(e2e2)), { recursive: true });
  fs.writeFileSync(tryFile(e2e2), 'この実行で書いた\n');
  assert.equal(run({}, e2e2, '結合', '--written', 'work/.e2e/try-files/試し-結合-TC-001.e2e.ts').status, 0);
});

test('ほかの工程の同じ ID の try-files は、新しい名前も旧い名前も書き換えず、消さない', () => {
  const e2e = setup('g');
  const dir = path.join(e2e, 'work', '.e2e', 'try-files');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '試し-単体-TC-001.e2e.ts'), '単体の新しい名前\n');
  fs.writeFileSync(path.join(dir, '試し-TC-001.e2e.ts'), "test('試し 単体-TC-001 一覧を開く', () => {});\n");
  const r = run({}, e2e, '結合');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(path.join(dir, '試し-単体-TC-001.e2e.ts'), 'utf8'), '単体の新しい名前\n');
  assert.equal(fs.readFileSync(path.join(dir, '試し-TC-001.e2e.ts'), 'utf8'), "test('試し 単体-TC-001 一覧を開く', () => {});\n");
  assert.equal(fs.readFileSync(tryFile(e2e), 'utf8'), MOVED);
});

test('この工程の旧い名前の try-files は、中身が違うときは聞いてから、新しい名前に置き換える', () => {
  const e2e = setup('h');
  const old = path.join(e2e, 'work', '.e2e', 'try-files', '試し-TC-001.e2e.ts');
  fs.mkdirSync(path.dirname(old), { recursive: true });
  fs.writeFileSync(old, "test('試し 結合-TC-001 一覧を開く', () => {});\n");
  let r = run({}, e2e, '結合');
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).上書きするファイル, ['work/.e2e/try-files/試し-TC-001.e2e.ts']);
  assert.equal(fs.existsSync(old), true);
  assert.equal(fs.existsSync(tryFile(e2e)), false);
  r = run({}, e2e, '結合', '--write');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.readFileSync(tryFile(e2e), 'utf8'), MOVED);
  assert.ok(JSON.parse(r.stdout).消した.includes('work/.e2e/try-files/試し-TC-001.e2e.ts'));
});

test('report.json か counts.json がないときは、終了コード 1 と理由の 2 行で止まり、引数の誤りは 2', () => {
  let r = run({ FAKE_REPORT: '0' }, setup('d'), '結合');
  assert.equal(r.status, 1);
  // 理由の行が、試しの結果がないことと出力の最後の行を出すことを確かめるため
  assert.match(r.stderr, /^理由: 試しのテストの結果 work\/results\/try\/report.json がない\(最後の行\)$/m);
  r = run({ FAKE_COUNTS: '0' }, setup('e'), '結合');
  assert.equal(r.status, 1);
  // 件数を数えるサービスが結果を書かないときの理由の行を確かめるため
  assert.match(r.stderr, /^理由: 件数を数えるサービスが work\/logs\/counts.json を書いていない/m);
  // ユーザーが次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run({}, setup('f')).status, 2);
});

test('試しのテストが 0 本のときは、try-files を空で作り、タグ prep の準備の確かめを同じ出力先で実行する', () => {
  const e2e = path.join(tmp, 'zero', 'e2e');
  fs.mkdirSync(path.join(e2e, 'cases', '結合'), { recursive: true });
  const r = run({}, e2e, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(e2e, 'work', 'logs', 'npm-args.txt'), 'utf8'), 'run e2e -- run --tag prep --output work/results/try lib/ cases/結合/');
  assert.equal(fs.statSync(path.join(e2e, 'work', '.e2e', 'try-files')).isDirectory(), true);
  assert.deepEqual(fs.readdirSync(path.join(e2e, 'work', '.e2e', 'try-files')), []);
  assert.equal(fs.existsSync(path.join(e2e, 'work', 'results', 'try', 'counts.json')), true);
});

test('工程が決まらない旧い名前の try-files は、消さずに知らせ、定義はこのスキルが try-files を消すと書く', () => {
  const e2e = setup('u');
  const dir = path.join(e2e, 'work', '.e2e', 'try-files');
  fs.mkdirSync(path.join(dir, '試し-x.e2e.ts'), { recursive: true });
  fs.writeFileSync(path.join(dir, '試し-TC-009.e2e.ts'), 'export {};\n');
  const r = run({}, e2e, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).工程が決まらない試しのファイル, ['work/.e2e/try-files/試し-TC-009.e2e.ts']);
  // 工程が決まらない試しのファイルの案内が出ることを確かめるため
  assert.match(r.stderr, /^案内: work\/\.e2e\/try-files\/試し-TC-009\.e2e\.ts: .*同じ名前のファイルがあるときは、e2e のフォルダの外に移す/m);
  assert.equal(fs.existsSync(path.join(dir, '試し-TC-009.e2e.ts')), true);
  const layout = JSON.parse(fs.readFileSync(new URL('../../assets/e2e-layout.json', import.meta.url), 'utf8'));
  assert.ok(layout.places.find((p) => p.path === 'work/.e2e/try-files/**').delete.includes('setting-up-e2e-test-data'));
});
