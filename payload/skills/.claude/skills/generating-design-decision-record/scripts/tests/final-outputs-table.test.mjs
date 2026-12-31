#!/usr/bin/env node
// 目的: このスキルの SKILL.md の最終出力の表が、結果のフォルダの 決定の選択.html、決定の選択.json、承認の記録.json、.gitignore と、プロジェクトの直下の決定の記録を通し、表にないファイルを止めることを、check-final-outputs.mjs で確かめる
// 引数: なし(node --test で実行する)
// 読むもの: スキルの SKILL.md と、1 つ上の check-final-outputs.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 最終出力の確かめは、共有の 1 本(../共通/scripts/shared/)を呼ぶ。指摘は標準出力の JSON に出る
function finalCheck(cwd, skillMd, work, ...pairs) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'shared');
  const r = spawnSync(process.execPath, [path.join(dir, '確かめる.mjs'), path.join(dir, 'まとめ.sql/最終出力.sql'), `skill:=${skillMd}`, `作業:=${work}`, ...pairs.map((p) => `埋:${p.replace('=', ':=')}`)], { encoding: 'utf8', cwd });
  return { status: r.status, stdout: r.stdout, stderr: `${r.stdout}${r.stderr}` };
}

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'final-outputs-table-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('このスキルの SKILL.md の表で、.gitignore は通り、表にないファイルは止まる', () => {
  const project = path.join(tmp, 'project');
  const results = path.join(tmp, 'real');
  fs.mkdirSync(project);
  fs.mkdirSync(results);
  fs.writeFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), 'x\n');
  for (const f of ['.gitignore', '決定の選択.html', '決定の選択.json', '承認の記録.json']) fs.writeFileSync(path.join(results, f), 'x\n');
  const tools = path.join(tmp, '.tools');
  fs.mkdirSync(path.join(tools, 'node_modules'), { recursive: true });
  for (const f of ['.gitignore', 'package.json', 'package-lock.json']) fs.writeFileSync(path.join(tools, f), 'x\n');
  const run = () => finalCheck(undefined, path.join(SKILL, 'SKILL.md'), project, `結果のフォルダ=${results}`, `プロジェクトのフォルダ=${project}`, `ツールのフォルダのパス=${tools}`);
  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  fs.writeFileSync(path.join(results, 'メモ.md'), 'x\n');
  const ng = run();
  assert.equal(ng.status, 1, ng.stderr);
  assert.match(ng.stderr, /メモ\.md が最終出力の表のどの行にも当たらない/);
});
