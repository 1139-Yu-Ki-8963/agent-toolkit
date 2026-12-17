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
  // このスキルの SKILL.md の表で、.gitignore は通り、表にないファイルは止まる。
  const realSkill = path.join(path.dirname(script), '..', 'SKILL.md');
  const project = path.join(tmp, 'project');
  const results = path.join(tmp, 'real');
  fs.mkdirSync(project);
  fs.mkdirSync(results);
  fs.writeFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), 'x\n');
  for (const f of ['.gitignore', '決定の選択.html', '決定の選択.json', '承認の記録.json']) fs.writeFileSync(path.join(results, f), 'x\n');
  const tools = path.join(tmp, '.tools');
  fs.mkdirSync(path.join(tools, 'node_modules'), { recursive: true });
  for (const f of ['.gitignore', 'package.json', 'package-lock.json']) fs.writeFileSync(path.join(tools, f), 'x\n');
  const runReal = () => run(realSkill, project, `結果のフォルダ=${results}`, `プロジェクトのフォルダ=${project}`, `ツールのフォルダのパス=${tools}`);
  const ok = runReal();
  assert.equal(ok.status, 0, ok.stderr);
  fs.writeFileSync(path.join(results, 'メモ.md'), 'x\n');
  const ng = runReal();
  assert.equal(ng.status, 1, ng.stderr);
  assert.match(ng.stderr, /メモ\.md が最終出力の表のどの行にも当たらない/);
  console.log('check-final-outputs.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
