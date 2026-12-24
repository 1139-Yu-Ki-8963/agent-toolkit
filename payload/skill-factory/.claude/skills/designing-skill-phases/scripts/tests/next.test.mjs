#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、終了コードで行き先を分けて SKILL.md の step で止まること、値を次の step に渡すこと、書く一覧を値にして、ファイルを書くツールで書く SKILL.md の step 9-2 で止まること、上書きの値で --overwrite を付けること、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の next.mjs、2 つ上の SKILL.md と assets/手順の進め方/流れ.md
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

// 偽のスクリプトは、受けた引数を <スキル>/calls.jsonl に 1 行ずつ追加し、<スキル>/behavior.json の、スクリプトの名前の配列の n 回目の {stdout, stderr, code} を返す
const FAKE = `import fs from 'node:fs'; import path from 'node:path';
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
  return { dir, work };
};
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...a], { encoding: 'utf8', env: { ...process.env, DESIGNING_SKILL_PHASES_SKILL_DIR: c.dir } });
const SET = (overwrite) => ['--set', '構成の案のパス=out/skills/checking-logs/構成の案.md', '--set', `上書きを受けた=${overwrite}`];
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 3);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('8-2 は返り値の 2 つのファイルを渡し、終了コード 1 の標準出力を指摘の和集合にして 8-3 で止まる', () => {
  const c = setup({ 'make-union.mjs': [{ code: 1, stdout: '| 値の番号 | 足りない記述 |\n|---|---|\n| 3 | 目的が章 1 にない |\n' }] });
  const r = run(c, '8-2', ...SET('いいえ'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '8-3');
  assert.deepEqual(calls(c)[0].args, [path.join(c.work, 'レビュアーの返り値-1.md'), path.join(c.work, 'レビュアーの返り値-2.md')]);
  assert.match(values(c)['指摘の和集合'], /\| 3 \| 目的が章 1 にない \|/);
});

test('8-2 は終了コード 0 で「指摘なし」を指摘の和集合にして 8-3 で止まる', () => {
  const c = setup({ 'make-union.mjs': [{ code: 0, stdout: '指摘なし\n' }] });
  const r = run(c, '8-2', ...SET('いいえ'));
  assert.equal(outOf(r)['次の step'], '8-3');
  assert.equal(values(c)['指摘の和集合'], '指摘なし');
});

test('9-1 は上書きを受けていないとき --overwrite を付けず、終了コード 0 で「書く」と書く一覧を値にして SKILL.md の 9-2 で止まり、2 回目は --overwrite を付け、終了コード 3 で 9-4 で止まる', () => {
  const pair = { 書くパス: '/w/out/skills/checking-logs/構成の案.md', 一時フォルダの中のパス: '/t/書く中身/構成の案.md' };
  const c = setup({ 'write-structure-plan.mjs': [
    { code: 0, stdout: JSON.stringify({ 書く一覧: [pair], 変更なし: [] }) },
    { code: 3, stdout: JSON.stringify({ 書く一覧: [], 変更なし: [pair.書くパス] }) },
  ] });
  const r = run(c, '9-1', ...SET('いいえ'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '9-2');
  assert.deepEqual(outOf(r).値['書く一覧'], [pair]);
  assert.deepEqual(calls(c)[0].args, ['out/skills/checking-logs/構成の案.md', path.join(c.work, '構成の案の下書き.md'), c.work]);
  assert.equal(values(c)['書き換えの有無'], '書く');
  const r2 = run(c, '9-1');
  assert.equal(outOf(r2)['次の step'], '9-4');
  assert.equal(calls(c)[1].args.at(-1), '--overwrite');
  assert.equal(values(c)['書き換えの有無'], '変更なし');
  assert.deepEqual(values(c)['書く一覧'], []);
});

test('9-3 は書く一覧のファイルを渡し、終了コード 0 で 9-4 で止まり、1 で中止の 2 行を写す', () => {
  const c = setup({ 'check-written-files.mjs': [{ code: 0 }, { code: 1, stderr: '理由: ファイルを書くツールで書いた中身が、書く中身と違う: x。\nユーザーが次にすること: 書くパスのファイルを確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '9-3');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '9-4');
  assert.deepEqual(calls(c)[0].args, [path.join(c.work, '書く一覧.json')]);
  const r2 = run(c, '9-3');
  assert.equal(r2.status, 1);
  assert.equal(outOf(r2)['次の step'], '中止');
  assert.match(r2.stderr, /^理由: ファイルを書くツールで書いた中身が、書く中身と違う/);
});

test('9-1 は上書きを受けたとき --overwrite を付け、終了コード 4 で 3-1 で止まる', () => {
  const c = setup({ 'write-structure-plan.mjs': [{ code: 4, stdout: 'x\n' }] });
  const r = run(c, '9-1', ...SET('はい'));
  assert.equal(outOf(r)['次の step'], '3-1');
  assert.equal(calls(c)[0].args.at(-1), '--overwrite');
});

test('スクリプトが中止したときは、標準エラーの 2 行を写して終了コード 1', () => {
  const c = setup({ 'write-structure-plan.mjs': [{ code: 1, stderr: '理由: x を書けない。\nユーザーが次にすること: フォルダの権限を確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '9-1', ...SET('いいえ'));
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: x を書けない。\nユーザーが次にすること: /);
});

test('--set の値が足りないときと、SKILL.md の step の番号と、一時フォルダがないときは終了コード 2', () => {
  const c = setup({});
  const r = run(c, '8-2');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: 構成の案のパス/);
  assert.equal(run(c, '8-3').status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない'), '8-2']).status, 2);
});
