#!/usr/bin/env node
// 目的: write-structure-plan.mjs が、構成の案のパス(最終出力の置き場)に書かず、ファイルがないときは書く中身を一時フォルダの 書く中身/構成の案.md に作って書く一覧を出して終了コード 0、中身が同じときは書く中身を作らずに 3、中身が違い --overwrite がないときは書く中身を作らずに 4 とパス、--overwrite があるときは書く中身を作って 0、下書きがないときに 1、引数の誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の write-structure-plan.mjs、references/ の形のファイル、ajv-skip.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-structure-plan.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-structure-plan-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const listOf = (work) => JSON.parse(fs.readFileSync(path.join(work, '書く一覧.json'), 'utf8'));

test('ないときは構成の案のパスに書かず、フォルダも作らずに、書く中身と書く一覧を作って 0', { skip: AJV_SKIP }, () => {
  const work = path.join(tmp, 'work-1'); fs.mkdirSync(work);
  const draft = path.join(work, '構成の案の下書き.md');
  const target = path.join(tmp, 'out-1', 'skills', 'checking-logs', '構成の案.md');
  fs.writeFileSync(draft, '# checking-logsの構成の案\n');
  const r = run(target, draft, work);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(target), false, '構成の案のパスに書いた');
  assert.equal(fs.existsSync(path.join(tmp, 'out-1')), false, '構成の案のパスのフォルダを作った');
  const staged = path.join(work, '書く中身', '構成の案.md');
  assert.equal(fs.readFileSync(staged, 'utf8'), '# checking-logsの構成の案\n');
  const want = { 書く一覧: [{ 書くパス: target, 一時フォルダの中のパス: staged }], 変更なし: [] };
  assert.deepEqual(JSON.parse(r.stdout), want);
  assert.deepEqual(listOf(work), want);
});

test('同じときは 3 で書く一覧が 0 件、違うときは --overwrite がなければ 4、あれば書く中身を作り、どれも構成の案のパスを変えない', { skip: AJV_SKIP }, () => {
  const work = path.join(tmp, 'work-2'); fs.mkdirSync(work);
  const draft = path.join(work, '構成の案の下書き.md');
  const target = path.join(tmp, 'out-2', '構成の案.md');
  fs.mkdirSync(path.dirname(target));
  fs.writeFileSync(target, '# checking-logsの構成の案\n');
  fs.writeFileSync(draft, '# checking-logsの構成の案\n');
  const r2 = run(target, draft, work);
  assert.equal(r2.status, 3);
  assert.deepEqual(JSON.parse(r2.stdout), { 書く一覧: [], 変更なし: [target] });
  assert.deepEqual(listOf(work).書く一覧, []);
  assert.equal(fs.existsSync(path.join(work, '書く中身')), false);
  fs.writeFileSync(draft, '# checking-logsの構成の案\n\n直した\n');
  const r3 = run(target, draft, work);
  assert.equal(r3.status, 4);
  assert.equal(r3.stdout, `${target}\n`);
  assert.equal(fs.existsSync(path.join(work, '書く中身')), false);
  const r4 = run(target, draft, work, '--overwrite');
  assert.equal(r4.status, 0, r4.stderr);
  assert.equal(fs.readFileSync(target, 'utf8'), '# checking-logsの構成の案\n', '構成の案のパスを書き換えた');
  assert.equal(fs.readFileSync(path.join(work, '書く中身', '構成の案.md'), 'utf8'), '# checking-logsの構成の案\n\n直した\n');
  assert.equal(JSON.parse(r4.stdout).書く一覧[0].書くパス, target);
});

test('下書きがないときは終了コード 1、引数が足りないときは 2 で中止の 2 行を出す', { skip: AJV_SKIP }, () => {
  const r = run(path.join(tmp, 'x.md'), path.join(tmp, 'ない.md'), tmp);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 構成の案の下書きのファイル .* を読めない/);
  assert.match(r.stderr, /\nユーザーが次にすること: /);
  assert.equal(run(path.join(tmp, 'x.md'), path.join(tmp, 'ない.md')).status, 2);
});
