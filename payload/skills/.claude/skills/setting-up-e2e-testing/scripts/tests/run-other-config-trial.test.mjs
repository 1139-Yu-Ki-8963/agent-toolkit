#!/usr/bin/env node
// 目的: run-other-config-trial.mjs が、試しを実行して終了コードと、合格した試しのテストの題名と落ちたテストを伏せて出し、report.json がないときは「ない」を出して、どちらも 0 で終わり、引数がないときは 2 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の run-other-config-trial.mjs と read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(偽の npm と e2e のフォルダ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'run-other-config-trial.mjs');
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
const run = (args, env = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...env } });

test('試しの結果の題名と、伏せて読んだ report.json を出し、試しが落ちても 0', () => {
  const r = run([e2e], { FAKE_NPM_EXIT: '1' });
  assert.equal(r.status, 0, r.stderr);
  const [first, ...rest] = r.stdout.split('\n');
  const j = JSON.parse(first)['実行の方法の確認の結果'];
  assert.equal(j['終了コード'], 1);
  assert.equal(j['report.json'], 'ある');
  assert.deepEqual(j['合格した試しのテストの題名'], ['部屋の一覧: メニューの「部屋」']);
  assert.deepEqual(j['落ちたテスト'], ['試し > 予約の詳細: 一覧の行: failed']);
  assert.match(rest.join('\n'), /伏せた行:/);
});

test('report.json がないときは「ない」で 0、引数がないときは 2', () => {
  fs.rmSync(path.join(e2e, 'work'), { recursive: true, force: true });
  const r = run([e2e], { FAKE_NO_REPORT: '1', FAKE_NPM_EXIT: '1' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['実行の方法の確認の結果']['report.json'], 'ない');
  assert.equal(run([]).status, 2);
});
