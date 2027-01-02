#!/usr/bin/env node
// 目的: このスキルの SKILL.md の最終出力の表が、make-sample.mjs の見本のプロジェクトの出力(DESIGN.md、結果のフォルダの .gitignore とデザインシステム.html)に当たり、結果のフォルダに表にないファイルが 1 つあるときは check-final-outputs.mjs が終了コード 1 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: スキルの SKILL.md と、1 つ上の check-final-outputs.mjs と make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESULT_REL, writeProject } from '../make-sample.mjs';

// 最終出力の確かめは、共有の 1 本(../共通/scripts/shared/)を呼ぶ。指摘は標準出力の JSON に出る
function finalCheck(cwd, skillMd, work, ...pairs) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared');
  const r = spawnSync(process.execPath, [path.join(dir, '確かめる.mjs'), path.join(dir, 'まとめ.sql/最終出力.sql'), `skill:=${skillMd}`, `作業:=${work}`, ...pairs.map((p) => `埋:${p.replace('=', ':=')}`)], { encoding: 'utf8', cwd });
  return { status: r.status, stdout: r.stdout, stderr: `${r.stdout}${r.stderr}` };
}

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-final-table-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const project = path.join(D, 'p');
const result = path.join(project, RESULT_REL);
fs.mkdirSync(result, { recursive: true });
writeProject(project);
fs.writeFileSync(path.join(result, '.gitignore'), '*\n');
fs.writeFileSync(path.join(result, 'デザインシステム.html'), '<html></html>');
const run = () => finalCheck(undefined, path.join(SKILL, 'SKILL.md'), project, `プロジェクトのフォルダ=${project}`, `結果のフォルダ=${result}`, `ツールのフォルダのパス=${path.join(SKILL, '.tools')}`);

const SKIP = fs.existsSync(path.join(SKILL, '.tools')) ? false : 'パッケージ(.tools/)がない';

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
