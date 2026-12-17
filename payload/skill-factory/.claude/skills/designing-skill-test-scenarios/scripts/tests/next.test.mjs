#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、続けて実行して SKILL.md の step で止まること、渡された値を引数にすること、案の実施する範囲の既定の値と --set の値で書く一覧を作ること、書く一覧と書き換えの有無と表示を値と欄「表示」に入れること、書く一覧が 0 件のときに書く step と確かめる step を飛ばすこと、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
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
  const dir = path.join(root, 'skills', 'designing-skill-test-scenarios');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const d of Object.values(STEPS)) fs.writeFileSync(path.join(dir, 'scripts', d.script), FAKE);
  fs.writeFileSync(path.join(dir, 'behavior.json'), JSON.stringify(behavior));
  const work = path.join(root, 'work'); fs.mkdirSync(work);
  return { dir, work, root };
};
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...a], { encoding: 'utf8', env: { ...process.env, DESIGNING_SKILL_TEST_SCENARIOS_SKILL_DIR: c.dir } });
const SET = ['--set', 'テスト計画書のパス=skills/summarizing-logs/tests/テスト計画書.md', '--set', '実施するケースの番号=すべて'];
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 7);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('2-4、2-5、3-1 を続けて実行し、テスト計画書のパスと実施するケースの番号と一時フォルダを渡して 3-2 で止まる', () => {
  const c = setup({});
  const r = run(c, '2-4', ...SET);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-2');
  assert.deepEqual(calls(c).map((x) => [x.name, x.args]), [
    ['read-test-plan.mjs', ['skills/summarizing-logs/tests/テスト計画書.md', c.work]],
    ['read-case-numbers.mjs', [c.work, 'すべて']],
    ['make-scenarios.mjs', [c.work]],
  ]);
  assert.equal(values(c)['実施するケースの番号'], 'すべて');
});

test('3-3 は一時フォルダを渡して 3-4 で止まる', () => {
  const c = setup({});
  const r = run(c, '3-3');
  assert.equal(outOf(r)['次の step'], '3-4');
  assert.deepEqual(calls(c)[0].args, [c.work]);
});

const LIST = (w) => JSON.stringify({ 書く一覧: [{ 書く先: '/p/テスト計画書.md', 中身のパス: w + '/書く中身/テスト計画書.md', 既にある: true }], 変更なし: [], 書き換えの有無: '書いた' }) + '\n';

test('4-1 は案の実施する範囲がないときに「正常系だけ」で書く一覧を作り、書く一覧と書き換えの有無を値にして、書く step 4-2 で止まり、--set の範囲で作り直す', () => {
  const c = setup({});
  fs.writeFileSync(path.join(c.dir, 'behavior.json'), JSON.stringify({ 'write-scenario-table.mjs': [{ code: 0, stdout: LIST(c.work) }, { code: 0, stdout: LIST(c.work).replace('書いた', '変更なし') }] }));
  const r1 = run(c, '4-1');
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(outOf(r1)['次の step'], '4-2');
  assert.deepEqual(calls(c).map((x) => [x.name, x.args]), [['write-scenario-table.mjs', [c.work, '正常系だけ']]]);
  assert.equal(values(c)['書き換えの有無'], '書いた');
  assert.equal(values(c)['案の実施する範囲'], '正常系だけ');
  assert.equal(values(c)['書く一覧'][0]['書く先'], '/p/テスト計画書.md');
  assert.equal(outOf(r1)['値']['書く一覧'][0]['中身のパス'], c.work + '/書く中身/テスト計画書.md');
  const r2 = run(c, '4-1', '--set', '案の実施する範囲=全件');
  assert.equal(outOf(r2)['次の step'], '4-2');
  assert.deepEqual(calls(c)[1].args, [c.work, '全件']);
  assert.equal(values(c)['書き換えの有無'], '変更なし');
});

test('4-1 の終了コード 3(書く一覧が 0 件)は、4-2 と 4-3 を飛ばして 4-4 の表示を作り、書き換えの有無を値にして 4-5 で止まる', () => {
  const c = setup({
    'write-scenario-table.mjs': [{ code: 3, stdout: '{"書く一覧":[],"変更なし":["/p/テスト計画書.md"],"書き換えの有無":"書いた"}\n' }],
    'show-scenarios.mjs': [{ code: 0, stdout: '**S1**\n- 流す順: 1\n' }],
  });
  const r = run(c, '4-1', '--set', '案の実施する範囲=全件');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '4-5');
  assert.deepEqual(calls(c).map((x) => x.name), ['write-scenario-table.mjs', 'show-scenarios.mjs']);
  assert.equal(values(c)['書き換えの有無'], '書いた');
  assert.equal(values(c)['書く一覧'], undefined);
});

test('4-3 は書いた中身を確かめ、4-4 の表示を欄「表示」に入れて 4-5 で止まる', () => {
  const c = setup({ 'show-scenarios.mjs': [{ code: 0, stdout: '**S1**\n- 流す順: 1\n\nこのスキルは、…\n' }] });
  const r = run(c, '4-3');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '4-5');
  assert.deepEqual(calls(c).map((x) => [x.name, x.args]), [['check-written.mjs', [c.work]], ['show-scenarios.mjs', [c.work]]]);
  assert.deepEqual(outOf(r)['表示'], ['**S1**', '- 流す順: 1', 'このスキルは、…']);
});

test('4-3 で書いた中身が違うときは、標準エラーの 2 行を写して中止する', () => {
  const c = setup({ 'check-written.mjs': [{ code: 1, stderr: '理由: /p/テスト計画書.md の中身が、一時フォルダの中の書く中身と違うか、ない。\nユーザーが次にすること: そのファイルの権限を確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '4-3');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: \/p\/テスト計画書\.md の中身が/);
});

test('スクリプトが中止したときは、標準エラーの 2 行を写して終了コード 1', () => {
  const c = setup({ 'read-test-plan.mjs': [{ code: 1, stderr: '理由: x.md を読めない。\nユーザーが次にすること: テスト計画書のパスを確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '2-4', ...SET);
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: x\.md を読めない。\nユーザーが次にすること: /);
});

test('--set の値が足りないときと、SKILL.md の step の番号と、一時フォルダがないときは終了コード 2', () => {
  const c = setup({});
  const r = run(c, '2-4', '--set', 'テスト計画書のパス=a.md');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: 実施するケースの番号/);
  assert.equal(run(c, '3-2').status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない'), '3-1']).status, 2);
});
