#!/usr/bin/env node
// 目的: 共通に 1 つだけ置いたテストを、使うスキルのフォルダごとに順に流す。不合格にはスキルの名前を出す
// 引数: [--reporter <node:test の reporter>] [--only <scripts/tests からの道>]... [スキルのフォルダ]...。スキルの指定がなければ使う全スキル
// 読むもの: このフォルダの まとめた物.json と、そこに書いたファイル、対象のスキルのフォルダ
// 書くもの: OS の一時フォルダに、対象のスキルの写し(共通のテストを元の場所に置いた物)。終わる前に消す
// 終了コード: 0 はすべて合格。1 は不合格がある
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillsRoot = path.resolve(here, '../../..');
const entries = JSON.parse(fs.readFileSync(path.join(here, 'まとめた物.json'), 'utf8'));
const args = process.argv.slice(2);
let reporter = 'spec';
const only = [];
const targets = [];
while (args.length) {
  const a = args.shift();
  if (a === '--reporter') reporter = args.shift();
  else if (a === '--only') only.push(args.shift());
  else targets.push(path.resolve(a));
}
if (reporter.includes('/')) reporter = path.resolve(reporter);
const all = [...new Set(entries.flatMap((e) => e.skills))].sort();
const skills = targets.length ? targets : all.map((s) => path.join(skillsRoot, s));

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'skill-tests-')));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

// 対象のスキルは写し、ほかのスキルと 共通/ はリンクにして、元と同じ並びにする
function stage(dir, index) {
  const name = path.basename(dir);
  const root = path.join(tmp, String(index), 'skills');
  fs.mkdirSync(root, { recursive: true });
  for (const other of fs.readdirSync(skillsRoot)) {
    if (other !== name) fs.symlinkSync(path.join(skillsRoot, other), path.join(root, other));
  }
  const staged = path.join(root, name);
  fs.cpSync(dir, staged, { recursive: true, verbatimSymlinks: true, filter: (s) => !['node_modules', '.tools'].includes(path.basename(s)) });
  // ツールのフォルダは本物のフォルダにして中身だけをリンクにする。丸ごとリンクにすると、実体がスキルの外になり、消せない場所と判定される
  const tools = path.join(dir, '.tools');
  if (fs.existsSync(tools)) {
    fs.mkdirSync(path.join(staged, '.tools'));
    for (const e of fs.readdirSync(tools)) fs.symlinkSync(path.join(tools, e), path.join(staged, '.tools', e));
  }
  for (const e of entries.filter((x) => x.skills.includes(name))) {
    const to = path.join(staged, 'scripts/tests', e.to);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(here, e.file), to);
  }
  return { name, staged };
}

const jobs = [];
skills.forEach((dir, i) => {
  const name = path.basename(dir);
  const mine = entries.filter((e) => e.skills.includes(name) && /(\.test\.(mjs|js)|^表で流す\.mjs)$/.test(e.to) && (!only.length || only.includes(e.to)));
  if (!mine.length) return;
  const { staged } = stage(dir, i);
  for (const e of mine) jobs.push({ name, staged, rel: e.to });
});

const run = ({ name, staged, rel }) => new Promise((done) => {
  const table = rel === '表で流す.mjs';
  const argv = [...(table ? [] : ['--test']), `--test-reporter=${reporter}`, path.join(staged, 'scripts/tests', rel)];
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_USE_ENV_PROXY;
  const child = spawn(process.execPath, argv, { cwd: staged, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => {
    process.stdout.write(`## ${name}\t${rel}\t${code === 0 ? '合格' : '不合格'}\t${code}\n`);
    if (code !== 0 || reporter !== 'spec') process.stdout.write(out.split(tmp).join('<tmp>'));
    if (code !== 0) process.exitCode = 1;
    done();
  });
});

if (!jobs.length) { process.stderr.write('流すテストがない\n'); process.exitCode = 1; }
let next = 0;
await Promise.all(Array.from({ length: 3 }, async () => { while (next < jobs.length) await run(jobs[next++]); }));
