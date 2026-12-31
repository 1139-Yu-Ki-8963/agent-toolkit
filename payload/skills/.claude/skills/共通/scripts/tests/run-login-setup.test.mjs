#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 run-login-setup が、setup が 0 で report.json があれば 0、setup が 0 でなければ 5 と「実行していない」、report.json がなければ 2 と「理由: 」の行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の e2eを動かす.mjs の行 run-login-setup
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-login-setup-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(e2e);
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
// 偽の npm: FAKE_NO_REPORT でなければ work/results/setup/report.json を書き、FAKE_NPM_EXIT で終わる。渡された置き場を印に残す。
fs.writeFileSync(path.join(bin, 'npm'), [
  '#!/usr/bin/env node',
  'const fs = require("fs");',
  'if (!process.env.FAKE_NO_REPORT) { fs.mkdirSync("work/results/setup", { recursive: true }); fs.writeFileSync("work/results/setup/report.json", "{}"); }',
  'fs.writeFileSync("args.txt", process.argv.slice(2).join(" ") + "|" + (process.env.PLAYWRIGHT_BROWSERS_PATH || ""));',
  'console.log("last line");',
  'process.exit(Number(process.env.FAKE_NPM_EXIT || 0));',
].join('\n'));
fs.chmodSync(path.join(bin, 'npm'), 0o755);
const run = (args, env = {}) => spawnSync(process.execPath, [script, table, 'run-login-setup', ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...env } });
const clean = () => fs.rmSync(path.join(e2e, 'work'), { recursive: true, force: true });

test('setup が 0 なら 0 で、置き場を PLAYWRIGHT_BROWSERS_PATH に渡す', () => {
  clean();
  const r = run([e2e, '--browsers-path', '/opt/browsers']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 'setup の終了コード': 0, '実行の方法の確認の結果': null });
  assert.equal(fs.readFileSync(path.join(e2e, 'args.txt'), 'utf8'), 'run e2e -- run lib/auth.setup.e2e.ts --output work/results/setup|/opt/browsers');
});

test('setup が 0 でなければ 5 と「実行していない」', () => {
  clean();
  const r = run([e2e], { FAKE_NPM_EXIT: '1' });
  assert.equal(r.status, 5, r.stderr);
  assert.equal(JSON.parse(r.stdout)['実行の方法の確認の結果'], '実行していない');
});

test('report.json がなければ 2 と理由、引数がなければ 2', () => {
  clean();
  const r = run([e2e], { FAKE_NO_REPORT: '1' });
  assert.equal(r.status, 2);
  // 結果のファイルがないことと、出力の最後の行が理由に出るのを確かめるため
  assert.match(r.stderr, /^理由: ログインの setup の結果 work\/results\/setup\/report.json がない\(last line\)/m);
  // 「ユーザーが次にすること: 」の行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(run([]).status, 2);
});
