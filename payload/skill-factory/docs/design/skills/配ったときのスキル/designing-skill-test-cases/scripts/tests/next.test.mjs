#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、続けて実行して SKILL.md の step で止まること、終了コードで行き先を分けること、値を次の step に渡すこと、上書きの値で --overwrite を付けて書く一覧を作ったあとに捨てて、ファイルを書く SKILL.md の step 4-4 で止まること、書いた中身を確かめたあとに要点の表示を欄「表示」に入れること、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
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
  const dir = path.join(root, 'skills', 'designing-skill-test-cases');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const d of Object.values(STEPS)) fs.writeFileSync(path.join(dir, 'scripts', d.script), FAKE);
  fs.writeFileSync(path.join(dir, 'behavior.json'), JSON.stringify(behavior));
  const work = path.join(root, 'work'); fs.mkdirSync(work);
  return { dir, work, root };
};
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...a], { encoding: 'utf8', env: { ...process.env, DESIGNING_SKILL_TEST_CASES_SKILL_DIR: c.dir } });
const SET = ['--set', 'テスト対象のスキルのフォルダ=skills/summarizing-logs', '--set', '出力先のフォルダ=skills/summarizing-logs/tests/'];
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 8);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('2-5 と 2-6 を続けて実行し、版とファイルの一覧と過去の判定の記録の行を値にして 2-7 で止まる', () => {
  const c = setup({
    'read-target-skill.mjs': [{ code: 0, stdout: JSON.stringify({ 版: '0123456789ab', ファイルの一覧: ['skills/summarizing-logs/SKILL.md'] }) }],
    'read-past-records.mjs': [{ code: 0, stdout: '"なし"\n' }],
  });
  const r = run(c, '2-5', ...SET);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '2-7');
  assert.deepEqual(calls(c).map((x) => [x.name, x.args]), [['read-target-skill.mjs', ['skills/summarizing-logs']], ['read-past-records.mjs', ['skills/summarizing-logs/tests/']]]);
  assert.equal(values(c)['版'], '0123456789ab');
  assert.equal(values(c)['過去の判定の記録の不合格と判定できないの行'], 'なし');
});

test('3-2 は、スキルのフォルダの 1 つ上の checking-skill-with-template の SKILL.md を渡し、突き合わせのスクリプトの一覧を値にして 3-3 で止まる', () => {
  const c = setup({ 'list-check-scripts.mjs': [{ code: 0, stdout: '["scripts/a.mjs"]\n' }] });
  const r = run(c, '3-2');
  assert.equal(outOf(r)['次の step'], '3-3');
  assert.deepEqual(calls(c)[0].args, [path.join(c.dir, '..', 'checking-skill-with-template', 'SKILL.md')]);
  assert.deepEqual(values(c)['突き合わせのスクリプトの一覧'], ['scripts/a.mjs']);
});

test('3-5 は一時フォルダを渡して 3-6 で止まる', () => {
  const c = setup({ 'make-views.mjs': [{ code: 0, stdout: 'テスト観点の一覧の元を書いた(観点 1 件)。\n' }] });
  const r = run(c, '3-5');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-6');
  assert.deepEqual(calls(c)[0].args, [c.work]);
});

test('3-7 は一時フォルダを渡して 4-1 で止まる', () => {
  const c = setup({ 'make-coverage.mjs': [{ code: 0, stdout: '対象 1 のうち、ケースあり 1、実行環境で作れない 0、未対応 0\n' }] });
  const r = run(c, '3-7');
  assert.equal(outOf(r)['次の step'], '4-1');
  assert.deepEqual(calls(c)[0].args, [c.work]);
});

test('4-2 は終了コード 4 でシナリオテストの表の有無を値にして 4-3 で止まり、上書きの値で --overwrite を付けて書く一覧を作ったあとに、書く step 4-4 で止まり、書く一覧を値にして上書きの値を捨てる', () => {
  const list = [{ 書く先: '/x/テスト計画書.md', 中身のパス: '/t/書く中身/テスト計画書.md', 既にある: true }];
  const c = setup({
    'write-test-plan.mjs': [{ code: 4, stdout: '{"上書きするパス":"x","シナリオテストの表":"ある"}\n' }, { code: 0, stdout: JSON.stringify({ 書く一覧: list, 変更なし: [] }) + '\n' }],
  });
  const r1 = run(c, '4-2', ...SET);
  assert.equal(outOf(r1)['次の step'], '4-3');
  assert.deepEqual(calls(c)[0].args, [c.work, 'skills/summarizing-logs/tests/']);
  assert.equal(values(c)['既にあるシナリオテストの表の有無'], 'ある');
  const r2 = run(c, '4-2', '--set', '上書き=はい');
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(outOf(r2)['次の step'], '4-4');
  assert.equal(calls(c)[1].args.at(-1), '--overwrite');
  assert.equal(calls(c).length, 2, '書く step 4-4 の前に、ほかのスクリプトを実行しない');
  assert.deepEqual(outOf(r2)['値']['書く一覧'], list);
  assert.equal(values(c)['上書き'], undefined);
  assert.equal(values(c)['書き換えの有無'], undefined);
});

test('4-5 は書いた中身を確かめて「書いた」を書き換えの有無にし、4-6 の要点を欄「表示」に入れて 4-7 で止まる', () => {
  const summary = '**テスト計画書の要点**\n- 1. テスト観点: 9 件(分類 7 つ)\n- 2. テストケース: 7 件(スクリプトで確かめる 2 件、スキルを流して確かめる 5 件)\n';
  const c = setup({ 'check-written.mjs': [{ code: 0 }], 'show-summary.mjs': [{ code: 0, stdout: summary }] });
  const r = run(c, '4-5', ...SET);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '4-7');
  assert.deepEqual(calls(c).map((x) => [x.name, x.args]), [['check-written.mjs', [c.work]], ['show-summary.mjs', ['skills/summarizing-logs/tests/']]]);
  assert.equal(values(c)['書き換えの有無'], '書いた');
  assert.equal(values(c)['テストケースの件数'], 7);
  assert.deepEqual(outOf(r)['表示'], summary.trim().split('\n'));
});

test('4-5 は書いた中身が違うときに、標準エラーの 2 行を写して中止する', () => {
  const c = setup({ 'check-written.mjs': [{ code: 1, stderr: '理由: x の中身が、一時フォルダの中の書く中身と違うか、ない。\nユーザーが次にすること: そのファイルの権限を確かめる。\n' }] });
  const r = run(c, '4-5', ...SET);
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: x の中身が/);
});

test('4-2 は終了コード 3 で「変更なし」にして、書く step を飛ばして 4-6 へ進む', () => {
  const c = setup({ 'write-test-plan.mjs': [{ code: 3, stdout: '{"書く一覧":[],"変更なし":["x"]}\n' }], 'show-summary.mjs': [{ code: 0, stdout: '- 2. テストケース: 1 件\n' }] });
  const r = run(c, '4-2', ...SET);
  assert.equal(outOf(r)['次の step'], '4-7');
  assert.deepEqual(calls(c).map((x) => x.name), ['write-test-plan.mjs', 'show-summary.mjs']);
  assert.equal(values(c)['書き換えの有無'], '変更なし');
});

test('スクリプトが中止したときは、標準エラーの 2 行を写して終了コード 1', () => {
  const c = setup({ 'read-target-skill.mjs': [{ code: 1, stderr: '理由: skills/x/SKILL.md がないか読めない。\nユーザーが次にすること: テスト対象のスキルのフォルダのパスを確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '2-5', ...SET);
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: skills\/x\/SKILL\.md がないか読めない。\nユーザーが次にすること: /);
});

test('--set の値が足りないときと、SKILL.md の step の番号と、一時フォルダがないときは終了コード 2', () => {
  const c = setup({});
  const r = run(c, '2-5');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: テスト対象のスキルのフォルダ/);
  assert.equal(run(c, '3-3').status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない'), '3-2']).status, 2);
});
