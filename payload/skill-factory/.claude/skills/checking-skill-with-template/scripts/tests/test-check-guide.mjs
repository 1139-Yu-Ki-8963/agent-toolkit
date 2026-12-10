#!/usr/bin/env node
// 目的: check-guide.mjs が、作り直した guide.html と同じときに 0 を、ないときと違うときと作り直せないときに 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: このスキルと同じフォルダの generating-skill-guide/scripts/generate-guide.mjs と make-sample.mjs(架空のスキルを作るために使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある。generating-skill-guide がないときは 2
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'check-guide.mjs');
const genDir = path.join(here, '..', '..', '..', 'generating-skill-guide', 'scripts');
if (!fs.existsSync(path.join(genDir, 'make-sample.mjs'))) {
  console.error('generating-skill-guide が、このスキルと同じフォルダにない。スキル generating-skill-guide を入れてから流してください。');
  process.exit(2);
}
const { writeFixtureSkill } = await import(pathToFileURL(path.join(genDir, 'make-sample.mjs')).href);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-guide-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  const d = writeFixtureSkill(path.join(tmp, 'summarizing-logs'));
  const skill = path.join(d, 'SKILL.md');
  const r1 = run(skill);
  assert.equal(r1.status, 1, 'guide.html がないときは 1');
  assert.ok(r1.stdout.includes('1 字も違わない状態でない'));
  assert.equal(spawnSync(process.execPath, [path.join(genDir, 'generate-guide.mjs'), d, path.join(d, 'guide.html')]).status, 0);
  assert.equal(run(skill).status, 0, '作り直したものと同じときは 0');
  fs.appendFileSync(path.join(d, 'SKILL.md'), '\n見本を作るコマンド: `sh x.sh "<見本のフォルダ>"`\n');
  const r2 = run(skill);
  assert.equal(r2.status, 1, '作り直せないときは 1');
  assert.ok(r2.stdout.includes('guide.html を作り直せない'));
  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('test-check-guide.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
