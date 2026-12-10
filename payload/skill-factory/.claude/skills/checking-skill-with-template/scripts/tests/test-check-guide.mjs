#!/usr/bin/env node
// 目的: check-guide.mjs が、generate-guide.mjs を環境変数、同じフォルダ(リンクのままと実体)、公開の置き場の形の順に見つけ、作り直した guide.html と同じときに 0 を、ないときと違うときと作り直せないときと見つからないときに 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: このスキルのフォルダと、スキル generating-skill-guide のフォルダ(check-guide.mjs と同じ探し方で見つけ、一時フォルダに写して使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(公開の置き場の形の 2 つの木と、架空のスキルを置き、終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある。2 は generating-skill-guide が見つからない
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findGuideGenerator } from '../check-guide.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const selfDir = path.join(here, '..', '..');
const found = findGuideGenerator();
if (!found) {
  console.error('generating-skill-guide が見つからない。環境変数 SKILL_GUIDE_GENERATOR に generate-guide.mjs のパスを入れるか、スキル generating-skill-guide を入れてから流してください。');
  process.exit(2);
}
const genSkill = path.dirname(path.dirname(fs.realpathSync(found)));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-guide-'));
// 環境変数 SKILL_GUIDE_GENERATOR を消して流し、置き場の形だけで見つかるかを確かめる。
const env = (extra = {}) => { const e = { ...process.env, ...extra }; if (!('SKILL_GUIDE_GENERATOR' in extra)) delete e.SKILL_GUIDE_GENERATOR; return e; };
const run = (checker, args, extra) => spawnSync(process.execPath, [path.join(checker, 'scripts', 'check-guide.mjs'), ...args], { encoding: 'utf8', env: env(extra) });
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(from, to, { recursive: true }); return to; };
try {
  // 公開の置き場の形: <x>/skill-factory/.claude/skills/ と <x>/skills/.claude/skills/ に分けて置く。
  const pub = path.join(tmp, 'pub');
  const checker = copy(selfDir, path.join(pub, 'skill-factory', '.claude', 'skills', 'checking-skill-with-template'));
  const gen = copy(genSkill, path.join(pub, 'skills', '.claude', 'skills', 'generating-skill-guide'));
  const { writeFixtureSkill } = await import(pathToFileURL(path.join(gen, 'scripts', 'make-sample.mjs')).href);
  const d = writeFixtureSkill(path.join(tmp, 'work', 'summarizing-logs'));
  const skill = path.join(d, 'SKILL.md');
  const r1 = run(checker, [skill]);
  assert.equal(r1.status, 1, `公開の置き場の形で、guide.html がないときは 1: ${r1.stderr}`);
  assert.ok(r1.stdout.includes('1 字も違わない状態でない'));
  assert.equal(spawnSync(process.execPath, [path.join(gen, 'scripts', 'generate-guide.mjs'), d, path.join(d, 'guide.html')]).status, 0);
  assert.equal(run(checker, [skill]).status, 0, '公開の置き場の形で、作り直したものと同じときは 0');

  // 同じフォルダに並べた形と、スキルのフォルダをシンボリックリンクで置いた形。
  const side = path.join(tmp, 'side', 'skills');
  const sideChecker = copy(selfDir, path.join(side, 'checking-skill-with-template'));
  copy(genSkill, path.join(side, 'generating-skill-guide'));
  assert.equal(run(sideChecker, [skill]).status, 0, '同じフォルダに並べた形は 0');
  const linked = path.join(tmp, 'linked');
  fs.mkdirSync(linked);
  fs.symlinkSync(sideChecker, path.join(linked, 'checking-skill-with-template'));
  assert.equal(run(path.join(linked, 'checking-skill-with-template'), [skill]).status, 0, 'リンクで置いた形は、実体のパスから見つけて 0');

  // 1 つだけ置いた形: 環境変数があれば見つかり、なければ見つからない。
  const lone = copy(selfDir, path.join(tmp, 'lone', 'checking-skill-with-template'));
  assert.equal(run(lone, [skill], { SKILL_GUIDE_GENERATOR: path.join(gen, 'scripts', 'generate-guide.mjs') }).status, 0, '環境変数が指すときは 0');
  const r2 = run(lone, [skill]);
  assert.equal(r2.status, 1, '見つからないときは 1(中止の 2 にしない)');
  assert.ok(r2.stdout.includes('guide.html を確かめられない(案内を作るスクリプトが見つからない)'));

  fs.appendFileSync(skill, '\n見本を作るコマンド: `sh x.sh "<見本のフォルダ>"`\n');
  const r3 = run(checker, [skill]);
  assert.equal(r3.status, 1, '作り直せないときは 1');
  assert.ok(r3.stdout.includes('guide.html を作り直せない'));
  assert.equal(run(checker, []).status, 2, '引数がないときは 2');
  console.log('test-check-guide.mjs: すべて合格');
} catch (e) {
  console.error(`test-check-guide.mjs: 不合格(${e.message})`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
