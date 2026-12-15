#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで実行して SKILL.md の step で止まること、終了コードで行き先を分けること、値を進め役の値に持つこと、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の next.mjs、2 つ上の SKILL.md と assets/進め役/流れ.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STEPS } from '../next.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'next.mjs');
const skill = path.join(here, '..', '..');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'next-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const headings = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/^### step (\d+-\d+) /gm)].map((m) => m[1]);

// 偽のスクリプトは、受けた引数を <スキル>/calls.jsonl に 1 行ずつ足し、<スキル>/behavior.json の、スクリプトの名前の配列の n 回目の {stdout, stderr, code} を返す
const FAKE = `const fs = require('fs'); const path = require('path');
const dir = path.dirname(path.dirname(process.argv[1])); const name = path.basename(process.argv[1]);
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ name, args: process.argv.slice(2) }) + '\\n');
const b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8'));
const cf = path.join(dir, 'count-' + name + '.txt'); const n = fs.existsSync(cf) ? Number(fs.readFileSync(cf, 'utf8')) : 0; fs.writeFileSync(cf, String(n + 1));
const list = b[name] || []; const x = list[Math.min(n, list.length - 1)] || { code: 0 };
if (x.stdout) process.stdout.write(x.stdout); if (x.stderr) process.stderr.write(x.stderr); process.exit(x.code || 0);
`;
let count = 0;
const setup = (behavior) => {
  const root = path.join(tmp, `case-${++count}`);
  const dir = path.join(root, 'skill');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const d of Object.values(STEPS)) fs.writeFileSync(path.join(dir, 'scripts', d.script), FAKE);
  fs.writeFileSync(path.join(dir, 'behavior.json'), JSON.stringify(behavior));
  const work = path.join(root, 'work'); fs.mkdirSync(work);
  return { dir, work, root };
};
const BASE = ['--set', 'ツールのフォルダのパス=/x/.tools', '--set', '最新版=0.5.0'];
const env = (c) => ({ ...process.env, GENERATING_DESIGN_MD_FROM_INVENTORY_SKILL_DIR: c.dir });
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...BASE, ...a], { encoding: 'utf8', cwd: c.root, env: env(c) });
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '進め役の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '進め役', '流れ.md'));
  assert.equal(flow.length, 2);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('3-3 は、ツールのフォルダと形と最新版と記録を渡し、終了コード 0 で 3-7、3 で 3-4 に止まり、JSON を仕様の版の確かめの結果にする', () => {
  const c = setup({ 'check-design-md-spec.js': [{ code: 0, stdout: '{"latest":"0.4.0","formVersion":"0.4.0"}\n' }, { code: 3, stdout: '{"latest":"0.5.0","formVersion":"0.4.0","latestCheckNeeded":true}\n' }] });
  let r = run(c, '3-3');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-7');
  assert.deepEqual(calls(c)[0].args, ['--tools', '/x/.tools', '--form', path.join(c.dir, 'references', 'DESIGN.mdの形.md'), '--latest', '0.5.0', '--record', '/x/.tools/checked-spec.json']);
  assert.equal(values(c)['仕様の版の確かめの結果'].latest, '0.4.0');
  r = run(c, '3-3');
  assert.equal(outOf(r)['次の step'], '3-4');
  assert.equal(values(c)['仕様の版の確かめの結果'].latestCheckNeeded, true);
});

test('3-6 は、一時フォルダの spec/ の道具と --write-record を渡し、終了コード 0 で 3-7 に止まる', () => {
  const c = setup({ 'check-design-md-spec.js': [{ code: 0, stdout: '{"latest":"0.5.0","match":true}\n' }] });
  const r = run(c, '3-6');
  assert.equal(outOf(r)['次の step'], '3-7', r.stderr);
  assert.deepEqual(calls(c)[0].args.slice(0, 2), ['--tools', `${c.work}/spec`]);
  assert.deepEqual(calls(c)[0].args.slice(-2), ['--write-record', '/x/.tools/checked-spec.json']);
  assert.equal(values(c)['最新版の仕様の確かめの結果'].match, true);
});

test('スクリプトが中止の 2 行を出して止まると、その 2 行を写して終了コード 1 で中止する', () => {
  const c = setup({ 'check-design-md-spec.js': [{ code: 1, stderr: '理由: 仕様が違う。\nユーザーが次にすること: 形を直す。\n' }] });
  const r = run(c, '3-3');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.equal(r.stderr, '理由: 仕様が違う。\nユーザーが次にすること: 形を直す。\n');
});

test('2 行を出さずに止まったスクリプトは、終了コードと標準エラーの 1 行目で 2 行を作る', () => {
  const c = setup({ 'check-design-md-spec.js': [{ code: 5, stderr: 'x\n' }] });
  const r = run(c, '3-6');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: step 3-6 の check-design-md-spec\.js が終了コード 5 で終わった\(x\)。\nユーザーが次にすること: /);
});

test('SKILL.md の step の番号、足りない値、一時フォルダがないときは、終了コード 2', () => {
  const c = setup({});
  let r = run(c, '3-4');
  assert.equal(r.status, 2);
  const fresh = setup({});
  r = spawnSync(process.execPath, [script, fresh.work, '3-3', '--set', 'ツールのフォルダのパス=/x'], { encoding: 'utf8', env: env(fresh) });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^足りない値: 最新版。/);
  assert.equal(fs.existsSync(path.join(fresh.dir, 'calls.jsonl')), false);
  r = spawnSync(process.execPath, [script, path.join(tmp, 'ない'), '3-3'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  r = spawnSync(process.execPath, [script, c.work, '3-3', '--set', 'x'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
});

test('3-6 は、最新版の仕様が形と違って終了コード 4 のときも、中止せずに 3-7 に止まり、JSON を最新版の仕様の確かめの結果にする', () => {
  const c = setup({ 'check-design-md-spec.js': [{ code: 4, stdout: '{"latest":"0.6.0","match":false,"latestSpecDiffers":true}\n' }] });
  const r = run(c, '3-6');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-7');
  assert.equal(values(c)['最新版の仕様の確かめの結果'].match, false);
});
