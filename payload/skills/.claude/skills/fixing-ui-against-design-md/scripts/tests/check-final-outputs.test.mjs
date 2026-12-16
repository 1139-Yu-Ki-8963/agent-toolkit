#!/usr/bin/env node
// 目的: check-final-outputs.mjs の終了コードが、合う場合に 0、合わない場合に 1、引数の誤りで 2 になるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-final-outputs.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-final-outputs-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  const skill = path.join(tmp, 'SKILL.md');
  fs.writeFileSync(skill, [
    '### 最終出力', '', '| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |', '|---|---|---|---|',
    '| 報告のフォルダ | フォルダ | `<出力先>/report/` | いいえ |',
    '| 報告書 | ファイル | `<出力先>/report/報告書.md` | いいえ |',
    '| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |', '',
  ].join('\n'));
  const work = path.join(tmp, 'work');
  fs.mkdirSync(path.join(work, 'out', 'report'), { recursive: true });
  assert.equal(run(skill, work, '出力先=out').status, 1, '報告書がないときは 1');
  fs.writeFileSync(path.join(work, 'out', 'report', '報告書.md'), '# 報告書\n');
  assert.equal(run(skill, work, '出力先=out').status, 0, '表のとおりのときは 0');
  fs.writeFileSync(path.join(work, 'out', 'report', 'メモ.md'), 'x\n');
  assert.equal(run(skill, work, '出力先=out').status, 1, '表にないファイルがあるときは 1');
  assert.equal(run(skill, work).status, 2, '山かっこの値がないときは 2');
  assert.equal(run(skill).status, 2, '引数が足りないときは 2');
  const piped = path.join(tmp, 'SKILL-piped.md');
  fs.writeFileSync(piped, [
    '### 最終出力', '', '| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |', '|---|---|---|---|',
    '| 一覧 | ファイル | `<出力先>/一覧.md`(列「A \\| B」を持つ) | いいえ |', '',
  ].join('\n'));
  assert.equal(run(piped, work, '出力先=out').status, 1, '見分け方に \\| を含む行で、ファイルがないときは 1');
  const outsideSkill = path.join(tmp, 'SKILL-outside.md');
  fs.writeFileSync(outsideSkill, [
    '### 最終出力', '', '| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |', '|---|---|---|---|',
    '| 結果のフォルダ | フォルダ | `<出力先>/`(直下に `一覧.md`、`回-*` だけがある) | いいえ |',
    '| 結果の置き場の .gitignore | 表の外(別のスキルが書く) | `.gitignore` | はい |', '',
  ].join('\n'));
  const res = path.join(tmp, 'res');
  fs.mkdirSync(path.join(res, 'out'), { recursive: true });
  for (const f of ['一覧.md', '回-1', '.gitignore']) fs.writeFileSync(path.join(res, 'out', f), 'x\n');
  assert.equal(run(outsideSkill, res, '出力先=out').status, 0, '表の外の行と、* を持つ名前に当たるファイルだけのときは 0');
  fs.writeFileSync(path.join(res, 'out', 'メモ.md'), 'x\n');
  assert.equal(run(outsideSkill, res, '出力先=out').status, 1, '表の外の行にも名前にも当たらないファイルがあるときは 1');
  console.log('check-final-outputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
