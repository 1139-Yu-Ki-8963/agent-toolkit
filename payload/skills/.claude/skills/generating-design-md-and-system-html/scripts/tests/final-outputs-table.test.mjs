#!/usr/bin/env node
// 目的: このスキルの SKILL.md の最終出力の表が、make-sample.mjs の見本のプロジェクトの出力(DESIGN.md、結果のフォルダの .gitignore とデザインシステム.html)に当たり、結果のフォルダに表にないファイルが 1 つあるときは check-final-outputs.mjs が終了コード 1 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: スキルの SKILL.md と、1 つ上の check-final-outputs.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESULT_REL, writeProject } from '../make-sample.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-final-table-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const project = path.join(D, 'p');
const result = path.join(project, RESULT_REL);
fs.mkdirSync(result, { recursive: true });
writeProject(project);
fs.writeFileSync(path.join(result, '.gitignore'), '*\n');
fs.writeFileSync(path.join(result, 'デザインシステム.html'), '<html></html>');
const run = () => spawnSync(process.execPath, [path.join(SKILL, 'scripts', 'check-final-outputs.mjs'), path.join(SKILL, 'SKILL.md'), project, `プロジェクトのフォルダ=${project}`, `結果のフォルダ=${result}`, `ツールのフォルダのパス=${path.join(SKILL, '.tools')}`], { encoding: 'utf8' });

const SKIP = fs.existsSync(path.join(SKILL, '.tools')) ? false : '道具(.tools/)がない';

test('表の出力がそろい、結果のフォルダに表にないファイルがないときは、終了コード 0', { skip: SKIP }, () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
});

test('結果のフォルダに表にないファイルが 1 つあるときは、終了コード 1 でそのパスを出す', () => {
  fs.writeFileSync(path.join(result, '決定の候補.json'), '{}');
  const r = run();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /決定の候補.json が最終出力の表のどの行にも当たらない/);
});
