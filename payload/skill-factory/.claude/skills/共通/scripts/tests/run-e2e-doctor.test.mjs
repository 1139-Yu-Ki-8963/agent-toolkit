#!/usr/bin/env node
// 目的: e2eを動かす.mjs の行 run-e2e-doctor が、ブラウザの確かめが通れば 0 と「要らない」、環境の置き場で通れば 0 と「環境の置き場を使う: 」、置き場がなければ 5 と「npm で入れる: 」、--install で入れて doctor が通れば 0、doctor の JSON を読めなければ 2 と「理由: 」の行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の e2eを動かす.mjs の行 run-e2e-doctor
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(偽の npm と npx、ブラウザの置き場。終わる前に消す)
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
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'run-e2e-doctor-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const e2e = path.join(tmp, 'e2e');
fs.mkdirSync(e2e);
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
const browsers = path.join(tmp, 'ms-playwright');
fs.mkdirSync(browsers);
const marker = path.join(tmp, 'installed');
// 偽の npm: doctor --json の JSON を出す。PLAYWRIGHT_BROWSERS_PATH が FAKE_GOOD_PATH と同じか、入れた印があればブラウザは通る。FAKE_DOCTOR_BROKEN なら JSON を出さずに 1。
fs.writeFileSync(path.join(bin, 'npm'), [
  '#!/usr/bin/env node',
  'const fs = require("fs");',
  'if (process.env.FAKE_DOCTOR_BROKEN) { console.error("boom"); process.exit(1); }',
  'const ok = (process.env.FAKE_GOOD_PATH && process.env.PLAYWRIGHT_BROWSERS_PATH === process.env.FAKE_GOOD_PATH) || fs.existsSync(process.env.FAKE_MARKER);',
  'const checks = [{ id: "node", status: "pass" }, ok ? { id: "browser", status: "pass", message: "chromium is installed" } : { id: "browser", status: "warn", message: "chromium is not installed; the first run downloads it, or run \\"npx @e2e-dev/web install chromium\\" now" }];',
  'console.log("> e2e doctor --json");',
  'console.log(JSON.stringify({ ok: true, checks }));',
  'process.exit(0);',
].join('\n'));
// 偽の npx: 入れた印を書く。FAKE_INSTALL_FAIL なら 1。
fs.writeFileSync(path.join(bin, 'npx'), '#!/usr/bin/env node\nif (process.env.FAKE_INSTALL_FAIL) process.exit(1);\nrequire("fs").writeFileSync(process.env.FAKE_MARKER, "x");\n');
fs.chmodSync(path.join(bin, 'npm'), 0o755);
fs.chmodSync(path.join(bin, 'npx'), 0o755);
const run = (args, env = {}) => {
  const e = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_MARKER: marker, ...env };
  delete e.PLAYWRIGHT_BROWSERS_PATH;
  if (env.PLAYWRIGHT_BROWSERS_PATH) e.PLAYWRIGHT_BROWSERS_PATH = env.PLAYWRIGHT_BROWSERS_PATH;
  return spawnSync(process.execPath, [script, table, 'run-e2e-doctor', ...args], { encoding: 'utf8', env: e });
};

test('ブラウザの確かめが通るときは 0 と「要らない」', () => {
  fs.writeFileSync(marker, 'x');
  const r = run([e2e]);
  fs.rmSync(marker);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['ブラウザの入れ方'], '要らない');
});

test('環境変数の置き場が doctor に渡って通るときは 0 と「要らない」', () => {
  const r = run([e2e], { PLAYWRIGHT_BROWSERS_PATH: browsers, FAKE_GOOD_PATH: browsers });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['ブラウザの入れ方'], '要らない');
});

test('PATH の上の e2e のコマンドの実体が渡す置き場で通るときは 0', () => {
  const shimDir = path.join(tmp, 'shim');
  fs.mkdirSync(shimDir);
  fs.writeFileSync(path.join(shimDir, 'e2e'), `#!/bin/sh\nPLAYWRIGHT_BROWSERS_PATH=${browsers} exec node e2e "$@"\n`);
  const r = run([e2e], { PATH: `${bin}${path.delimiter}${shimDir}${path.delimiter}${process.env.PATH}`, FAKE_GOOD_PATH: browsers });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['使った置き場'], browsers);
});

test('置き場がないときは 5 と「npm で入れる: 」の導入のコマンド', () => {
  const r = run([e2e]);
  assert.equal(r.status, 5, r.stderr);
  assert.equal(JSON.parse(r.stdout)['ブラウザの入れ方'], 'npm で入れる: npx @e2e-dev/web install chromium');
});

test('渡した置き場で通らないときも 3', () => {
  const r = run([e2e, '--browsers-path', path.join(tmp, 'nowhere')]);
  assert.equal(r.status, 5, r.stderr);
});

test('--install で入れて doctor が通るときは 0、入れられないときは 2 と理由', () => {
  const bad = run([e2e, '--install'], { FAKE_INSTALL_FAIL: '1' });
  assert.equal(bad.status, 2);
  // 失敗した導入のコマンドと終了コードが、理由に出ることを確かめるため
  assert.match(bad.stderr, /^理由: npx @e2e-dev\/web install chromium の終了コードが 1 だった/m);
  // 導入の失敗でも、次にすることの行が出ることを確かめるため
  assert.match(bad.stderr, /^ユーザーが次にすること: /m);
  const r = run([e2e, '--install']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(marker));
  fs.rmSync(marker);
});

test('doctor の JSON を読めず 0 でないときは 2 と理由、引数がないときも 2', () => {
  const r = run([e2e], { FAKE_DOCTOR_BROKEN: '1' });
  assert.equal(r.status, 2);
  // doctor を実行できない原因が、理由に出ることを確かめるため
  assert.match(r.stderr, /^理由: e2e の doctor を実行できない\(boom\)/m);
  assert.equal(run([]).status, 2);
});
