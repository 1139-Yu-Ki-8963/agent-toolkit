#!/usr/bin/env node
// 目的: check-in-db.mjs が、DB が断った理由を表の行にし、登録できたときは 0 行にし、登録のコマンドが動かないときと引数の誤りで止まるかを確かめる
// 引数: なし
// 読むもの: 1 つ上の check-in-db.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-in-db.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-in-db-test-'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
const skill = path.join(root, 'summarizing-logs');
fs.mkdirSync(path.join(skill, 'scripts'), { recursive: true });
for (const f of ['SKILL.md', 'scripts/a.mjs']) fs.writeFileSync(path.join(skill, f), 'x\n');
const run = (out, code, args = [root, skill]) => {
  const tool = path.join(root, 'register-db.mjs'); fs.writeFileSync(tool, `console.log(${JSON.stringify(out)}); process.exitCode = ${code};`);
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, SKILL_DB_TOOL: tool } });
};
const found = () => fs.readFileSync(path.join(root, 'DB の指摘.md'), 'utf8');

test('断った理由を 1 件 1 行にし、名指しされたファイルを箇所にする', () => {
  const r = run('断られた: summarizing-logs(2 件)\n  違反が残っている | summarizing-logs | 作る step のない最終出力 | 要約\n  外れ | summarizing-logs | summarizing-logs/scripts/a.mjs: 中身', 1);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(found().trim().split('\n'), [`| スキル管理 DB | 違反が残っている | ${skill}/SKILL.md | 作る step のない最終出力 / 要約 |`, `| スキル管理 DB | 外れ | ${skill}/scripts/a.mjs | summarizing-logs/scripts/a.mjs: 中身 |`]);
  const s = JSON.parse(fs.readFileSync(path.join(root, '対象のスキル.json'), 'utf8'));
  assert.equal(s.対象のファイルの一覧.length, 2); assert.match(s.スキルの中身のハッシュ値, /^[0-9a-f]{12}$/);
});
test('登録できたときは 0 行にする', () => { assert.equal(run('登録できた: summarizing-logs', 0).status, 0); assert.equal(found(), ''); });
test('登録のコマンドが結果を出さないとき、スキルがないとき、引数の誤りは 2', () => {
  assert.equal(run('停止した', 1).status, 2);
  assert.equal(run('登録できた: x', 0, [root, path.join(root, 'ない')]).status, 2);
  assert.equal(run('登録できた: x', 0, []).status, 2);
});
test('対象のスキルだけを渡すと、断られたときに 1、登録できたときに 0 を返す', () => {
  const ng = run('断られた: summarizing-logs(1 件)\n  違反', 1, [skill]);
  assert.equal(ng.status, 1); assert.match(ng.stdout, /違反/);
  assert.equal(run('登録できた: summarizing-logs', 0, [skill]).status, 0);
});
