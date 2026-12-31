#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 run-other-config-trial が、試しを実行して終了コードと、合格した試しのテストの題名と落ちたテストを伏せて出し、report.json がないときは「ない」を出して、どちらも 0 で終わり、引数がないときは 2 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の e2eを動かす.mjs の行 run-other-config-trial と read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(偽の npm と e2e のフォルダ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-other-config-trial-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(e2e);
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
const report = { run: { results: [
  { selected: true, kind: 'test', titlePath: ['試し', '部屋の一覧: メニューの「部屋」'], status: 'passed' },
  { selected: true, kind: 'test', titlePath: ['試し', '予約の詳細: 一覧の行'], status: 'failed' },
  { selected: false, kind: 'test', titlePath: ['外した'], status: 'skipped' },
] } };
fs.writeFileSync(path.join(bin, 'npm'), [
  '#!/usr/bin/env node',
  'const fs = require("fs");',
  'const d = "work/実行の方法の確認/results/実行の方法";',
  `if (!process.env.FAKE_NO_REPORT) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(d + "/report.json", ${JSON.stringify(JSON.stringify(report))}); }`,
  'process.exit(Number(process.env.FAKE_NPM_EXIT || 0));',
].join('\n'));
fs.chmodSync(path.join(bin, 'npm'), 0o755);
const decision = { 中身: { 'e2e.config.ts': "import base from '../../e2e.config.ts';\nexport default base;\n", 'tests/auth.setup.e2e.ts': "import '../../../lib/auth.setup.e2e.ts';\n", 'tests/試し-最初の画面.e2e.ts': "test('ログインのあとの最初の画面を開ける', () => {});\n" } };
const file = path.join(tmp, '決定.json');
fs.writeFileSync(file, JSON.stringify(decision));
const run = (args, env = {}) => spawnSync(process.execPath, [script, table, 'run-other-config-trial', ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...env } });

test('試しの結果の題名と、伏せて読んだ report.json を出し、試しが落ちても 0', { skip: AJV_SKIP }, () => {
  const r = run([e2e, file], { FAKE_NPM_EXIT: '1' });
  assert.equal(r.status, 0, r.stderr);
  for (const [f, s] of Object.entries(decision.中身)) assert.equal(fs.readFileSync(path.join(e2e, 'work', '実行の方法の確認', f), 'utf8'), s, f);
  const [first, ...rest] = r.stdout.split('\n');
  const j = JSON.parse(first)['実行の方法の確認の結果'];
  assert.equal(j['終了コード'], 1);
  assert.equal(j['report.json'], 'ある');
  assert.deepEqual(j['合格した試しのテストの題名'], ['部屋の一覧: メニューの「部屋」']);
  assert.deepEqual(j['落ちたテスト'], ['試し > 予約の詳細: 一覧の行: failed']);
  // 出力の残りの行に、「伏せた行: 」の行があることを確かめるため
  assert.match(rest.join('\n'), /伏せた行:/);
});

test('report.json がないときは「ない」で 0、引数がないときは 2', { skip: AJV_SKIP }, () => {
  fs.rmSync(path.join(e2e, 'work'), { recursive: true, force: true });
  const r = run([e2e, file], { FAKE_NO_REPORT: '1', FAKE_NPM_EXIT: '1' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['実行の方法の確認の結果']['report.json'], 'ない');
  assert.equal(run([]).status, 2);
  assert.equal(run([e2e]).status, 2, '決定の JSON がない');
  const bad = path.join(tmp, '形に合わない.json');
  fs.writeFileSync(bad, JSON.stringify({ 中身: { '../外.ts': 'x' } }));
  assert.equal(run([e2e, bad]).status, 2);
  assert.equal(fs.existsSync(path.join(e2e, 'work', '外.ts')), false, '形に合わないときは、何も書かない');
});

test('大きい report.json(3 MB)も、最後の行まで切れずに出し、終了コードだけを process.exitCode で決める', { skip: AJV_SKIP }, () => {
  fs.rmSync(path.join(e2e, 'work'), { recursive: true, force: true });
  const d = path.join(e2e, 'work', '実行の方法の確認', 'results', '実行の方法');
  fs.mkdirSync(d, { recursive: true });
  const rows = [{ selected: true, kind: 'test', titlePath: ['試し', '一覧'], status: 'passed' }];
  fs.writeFileSync(path.join(d, 'report.json'), `${JSON.stringify({ run: { results: rows }, 詳細: Array.from({ length: 100000 }, (_, i) => `行 ${i} の内容です`), 最後: '最後の行' }, null, 1)}\n`);
  const bigBin = path.join(tmp, 'bin2');
  fs.mkdirSync(bigBin, { recursive: true });
  fs.writeFileSync(path.join(bigBin, 'npm'), '#!/usr/bin/env node\n');
  fs.chmodSync(path.join(bigBin, 'npm'), 0o755);
  const r = spawnSync(process.execPath, [script, table, 'run-other-config-trial', e2e, file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, PATH: `${bigBin}${path.delimiter}${process.env.PATH}` } });
  assert.equal(r.status, 0, r.stderr);
  // 長い出力が、最後の行と「伏せた行: 」の行まで届くことを確かめるため
  assert.ok(r.stdout.includes('"最後": "最後の行"') && /伏せた行: .*\n$/.test(r.stdout), `出力が途中で切れている(${r.stdout.length} 字)`);
  // 出力を流し切れるように、終了コードを process.exitCode で渡していることを確かめるため
  assert.match(fs.readFileSync(script, 'utf8'), /process\.exitCode = e\.code/);
  // 出力を途中で切る process.exit(0) の行がないことを確かめるため
  assert.doesNotMatch(fs.readFileSync(script, 'utf8'), /^\s*process\.exit\(/m);
});
