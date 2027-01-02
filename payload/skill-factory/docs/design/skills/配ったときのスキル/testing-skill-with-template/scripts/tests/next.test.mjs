#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、終了コードで行き先を分けて SKILL.md の step で止まること、実行日時のフォルダのパスを値にすること、--set の JSON を文字列で渡すこと、標準出力を一時フォルダのファイルに書くこと、書く中身を作る step の標準出力の書く一覧を値にして SKILL.md の書く step で止まること、書いたあとに比べる step の終了コード 3 で判定へ進むこと、中止の 2 行を写すこと、足りない値で終了コード 2 になることを確かめる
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
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...a], { encoding: 'utf8', env: { ...process.env, TESTING_SKILL_SKILL_DIR: c.dir } });
const SET = ['--set', 'テスト計画書のパス=skills/memo/tests/テスト計画書.md', '--set', '出力先のフォルダ=テスト計画書のフォルダ', '--set', '流すシナリオの番号の一覧=流すとしたすべての行'];
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const outOf = (r) => JSON.parse(r.stdout);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 19);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('2-4 は 3-1 と 3-2 を流して 3-3 で止まり、実行日時のフォルダのパスを値にする', () => {
  const c = setup({ 'make-run-list.mjs': [{ code: 0, stdout: 'skills/memo/tests/2026-12-09-1030\n' }] });
  const r = run(c, '2-4', ...SET);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-3');
  assert.equal(outOf(r).値['実行日時のフォルダのパス'], 'skills/memo/tests/2026-12-09-1030');
  assert.deepEqual(calls(c).map((x) => x.name), ['read-test-plan.mjs', 'make-run-list.mjs', 'place-preconditions.mjs']);
  assert.deepEqual(calls(c)[0].args, ['skills/memo/tests/テスト計画書.md', '流すとしたすべての行', c.work]);
  assert.deepEqual(calls(c)[1].args, [c.work, 'テスト計画書のフォルダ']);
});

// 書く中身を作るスクリプトの標準出力の形(書く一覧)
const listOut = (...names) => `${JSON.stringify({ 書く一覧: names.map((n) => ({ 書くパス: `/run/${n}`, 一時フォルダの中のパス: `/tmp/書く中身/${n}` })) })}\n`;

test('4-2 は終了コードの JSON を文字列で渡し、0 で 5-1 を流して 5-2 で止まり、5-4 は 0 と 3 で書く一覧を値にして 5-5 で止まり、5-6 は 0 で 5-2、3 で 6-1 へ進む', () => {
  const rec = listOut('S1-1-実行の記録.md');
  const c = setup({
    'record-run.mjs': [{ code: 0, stdout: rec }, { code: 3, stdout: rec }],
    'check-written-files.mjs': [{ code: 0 }, { code: 3 }],
    'make-prompts.mjs': [{ code: 0 }, { code: 0 }],
  });
  const r = run(c, '4-2', ...SET, '--set', '実行日時のフォルダのパス=run', '--set', 'スクリプトの終了コード={"1":0}');
  assert.equal(outOf(r)['次の step'], '5-2', r.stderr);
  assert.deepEqual(calls(c)[0].args, [c.work, '{"1":0}']);
  const r1 = run(c, '5-4', '--set', 'いま処理している実行=S1-1');
  assert.equal(outOf(r1)['次の step'], '5-5', '実行の記録は、SKILL.md の step 5-5 で実行者が書く');
  assert.deepEqual(outOf(r1).値['書く一覧'], JSON.parse(rec).書く一覧, '標準出力の欄「書く一覧」を値にする');
  assert.deepEqual(calls(c).at(-1).args, [c.work, 'S1-1']);
  assert.equal(outOf(run(c, '5-6'))['次の step'], '5-2');
  assert.deepEqual(calls(c).at(-1), { name: 'check-written-files.mjs', args: [path.join(c.work, '書く一覧.json'), '5-6'] });
  assert.equal(outOf(run(c, '5-4', '--set', 'いま処理している実行=S1-1'))['次の step'], '5-5', '中断の基準に当たっても、実行の記録を書く step へ進む');
  const r3 = run(c, '5-6');
  assert.equal(outOf(r3)['次の step'], '6-3', '書いたあとに中断の基準に当たっていると 6-1 から判定へ進む');
});

test('6-1 は標準出力をファイルに書き、6-2 の 3 で 6-4 を流して 6-5 で止まり、6-6 から 6-7 の 3 で 6-8 を流して 6-9 で止まり、6-10 は 6-11、6-12 から 6-14 は 6-15、6-16 は 6-17 で止まる', () => {
  const c = setup({
    'compare-expected-values.mjs': [{ code: 0, stdout: '[{"ケース":"3"}]\n' }],
    'make-prompts.mjs': [{ code: 3 }, { code: 0 }],
    'save-answers.mjs': [{ code: 0, stdout: listOut('判定者の返り値-1.json', '判定者の返り値-2.json') }, { code: 0, stdout: listOut('判定者の返り値-3.json') }],
    'check-judgments.mjs': [{ code: 3, stdout: '{"判定":[],"割れた組":["4:S1-1"]}\n' }, { code: 0, stdout: '{"判定":[{"ケース":"4"}],"割れた組":[]}\n' }],
    'write-judgment-record.mjs': [{ code: 0, stdout: listOut('判定の記録.md') }],
  });
  const r = run(c, '6-1', ...SET, '--set', '実行日時のフォルダのパス=run');
  assert.equal(outOf(r)['次の step'], '6-5', r.stderr);
  assert.equal(outOf(r).値['書く一覧'].length, 2, '判定者の 2 つの返り値の書く一覧を値にする');
  assert.equal(fs.readFileSync(path.join(c.work, '値を比べたケースの合否.json'), 'utf8'), '[{"ケース":"3"}]\n');
  assert.deepEqual(calls(c).map((x) => x.name), ['compare-expected-values.mjs', 'make-prompts.mjs', 'save-answers.mjs']);
  const r2 = run(c, '6-6');
  assert.equal(outOf(r2)['次の step'], '6-9', r2.stderr);
  assert.deepEqual(calls(c).slice(-3).map((x) => x.name), ['check-written-files.mjs', 'check-judgments.mjs', 'make-prompts.mjs']);
  assert.deepEqual(calls(c).at(-2).args, ['skills/memo/tests/テスト計画書.md', 'run', 'run/判定者の返り値-1.json', 'run/判定者の返り値-2.json']);
  const r3 = run(c, '6-10');
  assert.equal(outOf(r3)['次の step'], '6-11');
  assert.deepEqual(calls(c).at(-1), { name: 'save-answers.mjs', args: [c.work, '3'] });
  assert.equal(outOf(r3).値['書く一覧'].length, 1);
  const r4 = run(c, '6-12');
  assert.equal(outOf(r4)['次の step'], '6-15', r4.stderr);
  assert.deepEqual(calls(c).slice(-3).map((x) => x.name), ['check-written-files.mjs', 'check-judgments.mjs', 'write-judgment-record.mjs']);
  assert.equal(calls(c).at(-2).args.length, 5, '3 体のときは返り値を 3 つ渡す');
  assert.equal(JSON.parse(fs.readFileSync(path.join(c.work, '判定の結果.json'), 'utf8')).判定.length, 1, '最後の check-judgments.mjs の標準出力を書く');
  assert.equal(outOf(r4).値['書く一覧'][0].書くパス, '/run/判定の記録.md');
  const r5 = run(c, '6-16');
  assert.equal(outOf(r5)['次の step'], '6-17');
  assert.deepEqual(calls(c).at(-1).name, 'check-written-files.mjs');
});

test('書いた中身が書く中身と違うときは、check-written-files.mjs の標準エラーの 2 行を写して中止する', () => {
  const c = setup({ 'check-written-files.mjs': [{ code: 1, stderr: '理由: ファイルを書くツールで書いた中身が、書く中身と違う: /run/判定の記録.md(ない)。\nユーザーが次にすること: 書くパスのファイルと、それを書いたファイルを書くツールの結果を確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '6-16');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: ファイルを書くツールで書いた中身が、書く中身と違う/);
});

test('スクリプトが中止したときは、標準エラーの 2 行を写して終了コード 1', () => {
  const c = setup({ 'copy-skill.mjs': [{ code: 1, stderr: '理由: テスト対象のスキルを実行のフォルダに写せない(x)。\nユーザーが次にすること: テスト対象のスキルのフォルダと出力先のフォルダの権限を確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '3-4');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: テスト対象のスキルを実行のフォルダに写せない\(x\)。\nユーザーが次にすること: /);
});

test('「~」で始まるテスト計画書のパスは、ホームのフォルダにしてスクリプトに渡す', () => {
  const TILDE = '~';
  const c = setup({ 'make-run-list.mjs': [{ code: 0, stdout: 'run\n' }] });
  const r = spawnSync(process.execPath, [script, c.work, '2-4', '--set', `テスト計画書のパス=${TILDE}/p.md`, '--set', '出力先のフォルダ=out', '--set', '流すシナリオの番号の一覧=S1'], { encoding: 'utf8', env: { ...process.env, TESTING_SKILL_SKILL_DIR: c.dir, HOME: c.work } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(calls(c)[0].args[0], path.join(c.work, 'p.md'));
});

test('--set の値が足りないときと、SKILL.md の step の番号と、一時フォルダがないときは終了コード 2', () => {
  const c = setup({});
  const r = run(c, '2-4');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: テスト計画書のパス/);
  assert.equal(run(c, '5-3').status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない'), '2-4']).status, 2);
});
