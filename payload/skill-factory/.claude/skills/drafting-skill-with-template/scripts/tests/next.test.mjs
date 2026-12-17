#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、終了コードで行き先を分けて SKILL.md の step で止まること、値を次の step に渡すこと、上書きの値で --overwrite を付けること、書くファイルの一覧を step 4-2 で置き換えて step 4-4 で追加すること、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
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
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...a], { encoding: 'utf8', env: { ...process.env, DRAFTING_SKILL_WITH_TEMPLATE_SKILL_DIR: c.dir } });
const SET = (overwrite) => ['--set', '出力先のフォルダ=skills/summarizing-logs', '--set', `上書きを受けた=${overwrite}`];
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 4);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('4-2 は上書きを受けていないとき --overwrite を付けず、終了コード 1 で中身が違うファイルのパスの一覧を持って 4-3 で止まる', () => {
  const c = setup({ 'write-skill-files.mjs': [{ code: 1, stdout: '{"中身が違うファイルのパスの一覧":["skills/summarizing-logs/SKILL.md"]}\n' }] });
  const r = run(c, '4-2', ...SET('いいえ'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '4-3');
  assert.deepEqual(calls(c)[0].args, [path.join(c.work, '書く中身'), 'skills/summarizing-logs']);
  assert.deepEqual(values(c)['中身が違うファイルのパスの一覧'], ['skills/summarizing-logs/SKILL.md']);
});

const COMMON = ['references/全スキル共通の決まり.md', 'scripts/check-final-outputs.mjs', 'scripts/tests/check-final-outputs.test.mjs'];
const pair = (rel) =>({ 書く先: `/w/skills/summarizing-logs/${rel}`, 一時フォルダの中のパス: `/t/書く中身/${rel}` });

test('4-2 は上書きを受けたとき --overwrite を付け、終了コード 0 で 4-4 と続けて、ファイルを書くツールで書く SKILL.md の step 4-5 で止まり、書くファイルの一覧と中身が同じファイルの一覧を持つ', () => {
  const c = setup({
    'write-skill-files.mjs': [{ code: 0, stdout: JSON.stringify({ 書くファイルの一覧: [pair('SKILL.md'), pair('references/全スキル共通の決まり.md')], 中身が同じファイルの一覧: ['skills/summarizing-logs/references/r.md', 'skills/summarizing-logs/scripts/check-final-outputs.mjs'] }) + '\n' }],
    'copy-common-files.mjs': [{ code: 0, stdout: JSON.stringify({ 写したファイルの一覧: COMMON, 書くファイルの一覧: [pair('references/全スキル共通の決まり.md'), pair('scripts/check-final-outputs.mjs')], 中身が同じファイルの一覧: ['skills/summarizing-logs/scripts/tests/check-final-outputs.test.mjs'] }) + '\n' }],
  });
  const r = run(c, '4-2', ...SET('はい'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '4-5');
  assert.deepEqual(calls(c).map((x) => x.name), ['write-skill-files.mjs', 'copy-common-files.mjs']);
  assert.equal(calls(c)[0].args.at(-1), '--overwrite');
  assert.deepEqual(calls(c)[1].args, [path.join(c.work, '書く中身'), 'skills/summarizing-logs']);
  // 全スキル共通のファイルは、4-2 の側の組とパスを捨てて、4-4 の結果を後ろに追加する
  assert.deepEqual(values(c)['書くファイルの一覧'], [pair('SKILL.md'), pair('references/全スキル共通の決まり.md'), pair('scripts/check-final-outputs.mjs')]);
  assert.deepEqual(outOf(r).値['書くファイルの一覧'], values(c)['書くファイルの一覧']);
  assert.deepEqual(values(c)['中身が同じファイルの一覧'], ['skills/summarizing-logs/references/r.md', 'skills/summarizing-logs/scripts/tests/check-final-outputs.test.mjs']);
});

test('4-4 は、出力先と同じ中身の全スキル共通のファイルを書くファイルの一覧から除く', () => {
  const c = setup({
    'write-skill-files.mjs': [{ code: 0, stdout: JSON.stringify({ 書くファイルの一覧: [pair('SKILL.md')], 中身が同じファイルの一覧: [] }) + '\n' }],
    'copy-common-files.mjs': [{ code: 0, stdout: JSON.stringify({ 写したファイルの一覧: COMMON, 書くファイルの一覧: [], 中身が同じファイルの一覧: COMMON.map((rel) => `skills/summarizing-logs/${rel}`) }) + '\n' }],
  });
  assert.equal(run(c, '4-2', ...SET('はい')).status, 0);
  assert.deepEqual(values(c)['書くファイルの一覧'], [pair('SKILL.md')]);
  assert.deepEqual(values(c)['中身が同じファイルの一覧'], COMMON.map((rel) => `skills/summarizing-logs/${rel}`));
});

test('4-2 を呼び直したときは、書くファイルの一覧を置き換え、組を重ねない', () => {
  const c = setup({
    'write-skill-files.mjs': [{ code: 0, stdout: JSON.stringify({ 書くファイルの一覧: [pair('SKILL.md')], 中身が同じファイルの一覧: [] }) + '\n' }],
    'copy-common-files.mjs': [{ code: 0, stdout: JSON.stringify({ 写したファイルの一覧: COMMON, 書くファイルの一覧: [pair('scripts/check-final-outputs.mjs')], 中身が同じファイルの一覧: [] }) + '\n' }],
  });
  assert.equal(run(c, '4-2', ...SET('はい')).status, 0);
  assert.equal(run(c, '4-2').status, 0);
  assert.deepEqual(values(c)['書くファイルの一覧'], [pair('SKILL.md'), pair('scripts/check-final-outputs.mjs')]);
});

test('4-6 は書く中身のフォルダと出力先のフォルダを渡し、終了コード 0 で 5-1 と続けて 5-2 で止まり、テストの終了コードの一覧を持つ', () => {
  const c = setup({ 'run-skill-tests.mjs': [{ code: 0, stdout: 'skills/summarizing-logs/scripts/tests/a.test.mjs: 終了コード 0\n' }] });
  const r = run(c, '4-6', ...SET('いいえ'));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '5-2');
  assert.deepEqual(calls(c).map((x) => x.name), ['check-written-files.mjs', 'run-skill-tests.mjs']);
  assert.deepEqual(calls(c)[0].args, [path.join(c.work, '書く中身'), 'skills/summarizing-logs']);
  assert.deepEqual(values(c)['テストの終了コードの一覧'], ['skills/summarizing-logs/scripts/tests/a.test.mjs: 終了コード 0']);
});

test('4-6 で中身が違うファイルがあるときは、標準エラーの 2 行を写して中止する', () => {
  const c = setup({ 'check-written-files.mjs': [{ code: 1, stderr: '理由: skills/summarizing-logs/SKILL.md が、書く中身のフォルダの中身と違うか、ない。\nユーザーが次にすること: 書き直す。\n' }] });
  const r = run(c, '4-6', ...SET('いいえ'));
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: skills\/summarizing-logs\/SKILL.md が、/);
  assert.deepEqual(calls(c).map((x) => x.name), ['check-written-files.mjs']);
});

test('スクリプトが中止したときは、標準エラーの 2 行を写して終了コード 1', () => {
  const c = setup({ 'run-skill-tests.mjs': [{ code: 1, stderr: '理由: テスト x が失敗した(なし)。\nユーザーが次にすること: スクリプトとテストを確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '5-1', ...SET('いいえ'));
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: テスト x が失敗した\(なし\)。\nユーザーが次にすること: /);
});

test('--set の値が足りないときと、SKILL.md の step の番号と、一時フォルダがないときは終了コード 2', () => {
  const c = setup({});
  const r = run(c, '4-2');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: 上書きを受けた/);
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
  assert.equal(run(c, '4-3').status, 2);
  assert.equal(run(c, '4-5').status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない'), '4-2']).status, 2);
});
