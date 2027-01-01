#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 run-prep-check-and-mask-reports が、実行の方法の確認のフォルダを消して prep:check を実行し、--copy-counts のときは件数を写し、2 つの report.json を伏せて出して 0 で終わり、report.json がないときと件数を写せないときは 2 と「理由: 」の行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の e2eを動かす.mjs の行 run-prep-check-and-mask-reports と read-masked.mjs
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-prep-check-and-mask-reports-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const e2e = path.join(tmp, 'e2e');
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
// 偽の npm: FAKE_NO_REPORT でなければ prep の report.json を書き、FAKE_COUNTS なら work/logs/counts.json も書く。
fs.writeFileSync(path.join(bin, 'npm'), [
  '#!/usr/bin/env node',
  'const fs = require("fs");',
  'fs.writeFileSync("npm-args.txt", process.argv.slice(2).join(" "));',
  'if (!process.env.FAKE_NO_REPORT) { fs.mkdirSync("work/results/prep", { recursive: true }); fs.writeFileSync("work/results/prep/report.json", "{\\"prep\\": 1}\\n"); }',
  'if (process.env.FAKE_COUNTS) { fs.mkdirSync("work/logs", { recursive: true }); fs.writeFileSync("work/logs/counts.json", "{\\"n\\": 3}"); }',
  'process.exit(Number(process.env.FAKE_NPM_EXIT || 0));',
].join('\n'));
fs.chmodSync(path.join(bin, 'npm'), 0o755);
const run = (args, env = {}) => spawnSync(process.execPath, [script, table, 'run-prep-check-and-mask-reports', ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...env } });
const fresh = () => {
  fs.rmSync(e2e, { recursive: true, force: true });
  fs.mkdirSync(path.join(e2e, 'work', 'results', 'setup'), { recursive: true });
  fs.mkdirSync(path.join(e2e, 'work', '実行の方法の確認', 'tests'), { recursive: true });
  fs.writeFileSync(path.join(e2e, 'work', 'results', 'setup', 'report.json'), '{"setup": 1}\n');
};

test('--copy-counts を渡さないときは、フォルダを消し、prep:check が落ちても 0 で、終了コードと伏せた報告を出す', () => {
  fresh();
  const r = run([e2e], { FAKE_NPM_EXIT: '1' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.split('\n');
  assert.deepEqual(JSON.parse(lines[0]), { 'prep:check の終了コード': 1 });
  assert.equal(lines[1], '伏せて読んだ setup と prep:check の報告:');
  // 出力に、setup の report.json が出ることを確かめるため
  assert.match(r.stdout, /setup\/report\.json/);
  // 出力に、prep の report.json が出ることを確かめるため
  assert.match(r.stdout, /prep\/report\.json/);
  assert.equal(fs.existsSync(path.join(e2e, 'work', '実行の方法の確認')), false);
  assert.equal(fs.existsSync(path.join(e2e, 'work', 'results', 'prep', 'counts.json')), false);
});

test('--copy-counts のときは件数を写し、写せないときは 2 と理由', () => {
  fresh();
  const ok = run([e2e, '--copy-counts'], { FAKE_COUNTS: '1' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(fs.readFileSync(path.join(e2e, 'work', 'results', 'prep', 'counts.json'), 'utf8'), '{"n": 3}');
  fresh();
  const bad = run([e2e, '--copy-counts']);
  assert.equal(bad.status, 2);
  // counts.json を写せないことが、理由に出るのを確かめるため
  assert.match(bad.stderr, /^理由: work\/logs\/counts.json を work\/results\/prep\/counts.json に写せない/m);
});

test('prep の report.json がないときは 2 と理由、引数がないときは 2', () => {
  fresh();
  const r = run([e2e], { FAKE_NO_REPORT: '1' });
  assert.equal(r.status, 2);
  // 準備の確かめの結果がないことが、理由に出るのを確かめるため
  assert.match(r.stderr, /^理由: 準備の確かめの結果 work\/results\/prep\/report.json がない/m);
  // 結果がないときも、次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run([]).status, 2);
  assert.equal(run([e2e, '結合']).status, 2);
  assert.equal(run([e2e, '--browsers-path']).status, 2);
});

test('prep:check は lib/ と、--stage の工程の置き場だけを実行する', () => {
  const args = () => fs.readFileSync(path.join(e2e, 'npm-args.txt'), 'utf8');
  fresh();
  assert.equal(run([e2e]).status, 0);
  assert.equal(args(), 'run prep:check -- lib/');
  fresh();
  const r = run([e2e, '--stage', '結合']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(args(), 'run prep:check -- lib/ cases/結合/');
  assert.equal(run([e2e, '--stage']).status, 2);
});

test('大きい報告(3 MB の report.json)も、最後の行まで切れずに出し、終了コードだけを process.exitCode で決める', () => {
  fresh();
  const big = `${Array.from({ length: 100000 }, (_, i) => `行 ${i} の内容です`).join('\n')}\n`;
  fs.writeFileSync(path.join(e2e, 'work', 'results', 'setup', 'report.json'), `${big}最後の行\n`);
  const r = spawnSync(process.execPath, [script, table, 'run-prep-check-and-mask-reports', e2e], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
  assert.equal(r.status, 0, r.stderr);
  // 長い出力が、最後の行と「伏せた行: 」の行まで届くことを確かめるため
  assert.ok(r.stdout.includes('最後の行') && /伏せた行: .*\n$/.test(r.stdout), '出力が途中で切れている');
  // 出力を流し切れるように、終了コードを process.exitCode で渡していることを確かめるため
  assert.match(fs.readFileSync(script, 'utf8'), /process\.exitCode = e\.code/);
  // 出力を途中で切る process.exit(0) の行がないことを確かめるため
  assert.doesNotMatch(fs.readFileSync(script, 'utf8'), /^\s*process\.exit\(/m);
});
