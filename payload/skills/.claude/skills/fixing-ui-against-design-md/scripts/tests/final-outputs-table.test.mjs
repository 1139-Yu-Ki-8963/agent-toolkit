#!/usr/bin/env node
// 目的: SKILL.md の最終出力の表が、スクリプトの書くファイルと、突き合わせのスキルが書いたファイルを持つ結果のフォルダと、画面の記録のスキルが書いた証跡のフォルダと設定を持つプロジェクトを、共通のスクリプト check-final-outputs.mjs で確かめて合うことと、表にないファイルをツールのフォルダに置くと終了コード 1 になることと、結果のフォルダの行が突き合わせのスキルの書くファイルの行を持たないことを確かめる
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
  if (photos) for (const n of ['前の記録.json', '後-1/結果.json']) touch(root, 'proj', 'e2e', 'reports', '作業の前後', '20261218-102030', n);
  if (photos) touch(root, 'proj', 'e2e', 'info', '作業の前後の設定.json');
  touch(root, 'proj', 'src', 'a.css');
  touch(root, 'proj', 'ui-check-results', '直さないと決めた箇所の一覧.json');
  const skill = path.join(root, 'skill');
  for (const n of ['.gitignore', 'package.json', 'package-lock.json']) touch(skill, '.tools', n);
  fs.mkdirSync(path.join(skill, '.tools', 'node_modules'));
  return { root, results, skill };
};
const run = (s) => spawnSync(process.execPath, [script, skillMd, s.root, `直した画面のファイルのパス=${path.join(s.root, 'proj', 'src', 'a.css')}`, `直さないと決めた箇所の一覧のパス=${path.join(s.root, 'proj', 'ui-check-results', '直さないと決めた箇所の一覧.json')}`, `プロジェクトのフォルダ=${path.join(s.root, 'proj')}`, `指摘の一覧のフォルダ=${s.results}`, '回=*', `ツールのフォルダのパス=${s.skill}/.tools`], { encoding: 'utf8' });

test('画面の記録のスキルが書いた証跡と設定があるプロジェクトは、表にないファイルが 0 件で、終了コード 0', () => {
  const r = run(setup());
  assert.equal(r.status, 0, r.stderr);
});

test('画面の記録がないプロジェクトも、終了コード 0', () => {
  const r = run(setup({ photos: false }));
  assert.equal(r.status, 0, r.stderr);
});

// 目的ごとの zip の SKILL.md は、ツールを共通のフォルダに置き、最終出力の表に行「ツールのフォルダ」を持たないので、この 1 件を飛ばす
const hasToolsRow = /^\| ツールのフォルダ \|/m.test(fs.readFileSync(skillMd, 'utf8'));
test('表にないファイルをツールのフォルダに置くと、終了コード 1', { skip: hasToolsRow ? false : '最終出力の表に行「ツールのフォルダ」がない' }, () => {
  const s = setup();
  touch(s.skill, '.tools', 'メモ.txt');
  const r = run(s);
  assert.equal(r.status, 1, r.stderr);
  assert.ok(r.stderr.includes('メモ.txt'), r.stderr);
});

test('結果のフォルダの行は、既にあるファイルと並べて書くフォルダとし、突き合わせのスキルが書くファイルの行を持たない', () => {
  const md = fs.readFileSync(skillMd, 'utf8');
  const table = md.slice(md.indexOf('### 最終出力'), md.indexOf('## できないこと'));
  assert.ok(table.includes('| 結果のフォルダ | フォルダ | `<指摘の一覧のフォルダ>/`(既にあるファイルと並べて書く)'));
  assert.ok(!table.includes('調べ直し-<回>/'));
  assert.ok(!table.includes('.gitignore`(突き合わせのスキル'));
});
