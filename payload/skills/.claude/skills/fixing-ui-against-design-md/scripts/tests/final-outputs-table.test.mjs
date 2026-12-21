#!/usr/bin/env node
// 目的: SKILL.md の最終出力の表が、スクリプトの書くファイルと、突き合わせのスキルが書いたファイルと、写真の確かめの写真(直しの写真/)を持つ結果のフォルダを、共通のスクリプト check-final-outputs.mjs で確かめて合うことと、表にないファイルを置くと終了コード 1 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-final-outputs.mjs、2 つ上の SKILL.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-final-outputs.mjs');
const skillMd = path.join(here, '..', '..', 'SKILL.md');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'final-outputs-table-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));

const touch = (...p) => { const f = path.join(...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x\n'); };
const setup = ({ photos = true } = {}) => {
  const root = fs.mkdtempSync(path.join(base, 'r-'));
  const results = path.join(root, 'results');
  for (const n of ['.gitignore', '指摘の一覧.html', '指摘の一覧.json', '直した行.json', '直す指摘の選択.json']) touch(results, n);
  for (const n of ['調べ直しの結果.html', '調べ直しの結果.json']) touch(results, '調べ直し-2', n);
  if (photos) for (const n of ['前-001.png', '後-001.png']) touch(results, '直しの写真', '20261218-102030', n);
  touch(root, 'proj', 'src', 'a.css');
  touch(root, 'proj', 'ui-check-results', '直さないと決めた箇所の一覧.json');
  const skill = path.join(root, 'skill');
  for (const n of ['.gitignore', 'package.json', 'package-lock.json']) touch(skill, '.tools', n);
  fs.mkdirSync(path.join(skill, '.tools', 'node_modules'));
  return { root, results, skill };
};
const run = (s) => spawnSync(process.execPath, [script, skillMd, s.root, `直した画面のファイルのパス=${path.join(s.root, 'proj', 'src', 'a.css')}`, `直さないと決めた箇所の一覧のパス=${path.join(s.root, 'proj', 'ui-check-results', '直さないと決めた箇所の一覧.json')}`, `指摘の一覧のフォルダ=${s.results}`, '回=*', `ツールのフォルダのパス=${s.skill}/.tools`], { encoding: 'utf8' });

test('写真の確かめの写真(直しの写真/)を持つ結果のフォルダは、表にないファイルが 0 件で、終了コード 0', () => {
  const r = run(setup());
  assert.equal(r.status, 0, r.stderr);
});

test('写真の確かめをしなかった結果のフォルダ(直しの写真/ がない)も、終了コード 0', () => {
  const r = run(setup({ photos: false }));
  assert.equal(r.status, 0, r.stderr);
});

test('表にないファイルを結果のフォルダに置くと、終了コード 1', () => {
  const s = setup();
  touch(s.results, '写真', '1-375.png');
  const r = run(s);
  assert.equal(r.status, 1, r.stderr);
  assert.ok(r.stderr.includes('写真'), r.stderr);
});
