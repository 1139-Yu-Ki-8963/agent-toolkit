#!/usr/bin/env node
// 目的: make-sample.mjs が、結果のフォルダと決定の記録の見本を書き、書くファイルが最終出力の表のものだけで、途中のファイルを残さず、2 回流しても同じ中身を書き、samples/ の見本と同じ中身になることと、見本のフォルダがないときに終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の make-sample.mjs と、scripts/tests/sample/ のファイル、スキルのフォルダの samples/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordProblems } from '../decision-record.mjs';

// 最終出力の確かめは、共有の 1 本(../共通/scripts/shared/)を呼ぶ。指摘は標準出力の JSON に出る
function finalCheck(cwd, skillMd, work, ...pairs) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared');
  const r = spawnSync(process.execPath, [path.join(dir, '確かめる.mjs'), path.join(dir, '最終出力.sql'), `skill:=${skillMd}`, `作業:=${work}`, ...pairs.map((p) => `埋:${p.replace('=', ':=')}`)], { encoding: 'utf8', cwd });
  return { status: r.status, stdout: r.stdout, stderr: `${r.stdout}${r.stderr}` };
}

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'make-sample.mjs');
const skillDir = path.join(here, '..', '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const RESULT = 'design-decision-results/2026-12-04-1030';
const read = (d) => Object.fromEntries(['DESIGN.mdの決定の記録.json', `${RESULT}/.gitignore`, `${RESULT}/決定の選択.html`, `${RESULT}/決定の選択.json`, `${RESULT}/承認の記録.json`].map((f) => [f, fs.readFileSync(path.join(d, 'sample-project', f), 'utf8')]));

test('結果のフォルダと決定の記録の見本を書き、2 回流しても同じ中身', { skip: AJV_SKIP }, () => {
  const a = path.join(tmp, 'a');
  const b = path.join(tmp, 'b');
  assert.equal(spawnSync(process.execPath, [script, a], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [script, b], { encoding: 'utf8' }).status, 0);
  const x = read(a);
  assert.deepEqual(x, read(b));
  assert.deepEqual(recordProblems(x['DESIGN.mdの決定の記録.json']), []);
  assert.equal(x[`${RESULT}/.gitignore`], '*\n');
});

test('結果のフォルダの直下は、決定の選択.html と決定の選択.json と承認の記録.json と .gitignore だけで、最終出力の表と合う', { skip: AJV_SKIP }, () => {
  const a = path.join(tmp, 'a');
  assert.deepEqual(fs.readdirSync(path.join(a, 'sample-project', RESULT)).sort(), ['.gitignore', '承認の記録.json', '決定の選択.html', '決定の選択.json']);
  const skill = path.join(skillDir, 'SKILL.md');
  const tools = path.join(tmp, '.tools');
  fs.mkdirSync(path.join(tools, 'node_modules'), { recursive: true });
  for (const f of ['.gitignore', 'package.json', 'package-lock.json']) fs.writeFileSync(path.join(tools, f), 'x\n');
  const r = finalCheck(undefined, skill, path.join(a, 'sample-project'), `プロジェクトのフォルダ=${path.join(a, 'sample-project')}`, `結果のフォルダ=${path.join(a, 'sample-project', RESULT)}`, `ツールのフォルダのパス=${tools}`);
  assert.equal(r.status, 0, r.stderr);
});

test('samples/ の見本は、見本を作るコマンドの出力と同じ中身', { skip: AJV_SKIP }, () => {
  const x = read(path.join(tmp, 'a'));
  assert.equal(fs.readFileSync(path.join(skillDir, 'samples', '決定の記録.txt'), 'utf8'), x['DESIGN.mdの決定の記録.json']);
  assert.equal(fs.readFileSync(path.join(skillDir, 'samples', '決定の選択.html'), 'utf8'), x[`${RESULT}/決定の選択.html`]);
});

test('見本のフォルダがないときは、終了コード 2 と中止の 2 行', () => {
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});
