#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、終了コードで行き先を分けて SKILL.md の step で止まること、値と表示を出すこと、承認の値で --承認 を付けること、4-1 で書く一覧を出すこと、4-3 で書いた中身を確かめること、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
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

// 偽のスクリプトは、受けた引数を <スキル>/calls.jsonl に 1 行ずつ追加し、<スキル>/behavior.json の、スクリプトの名前の配列の n 回目の {stdout, stderr, code, files} を返す。files は、一時フォルダに書くファイルの名前と中身
const FAKE = `import fs from 'node:fs'; import path from 'node:path';
const dir = path.dirname(path.dirname(process.argv[1])); const name = path.basename(process.argv[1]);
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ name, args: process.argv.slice(2) }) + '\\n');
const b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8'));
const cf = path.join(dir, 'count-' + name + '.txt'); const n = fs.existsSync(cf) ? Number(fs.readFileSync(cf, 'utf8')) : 0; fs.writeFileSync(cf, String(n + 1));
const list = b[name] || []; const x = list[Math.min(n, list.length - 1)] || { code: 0 };
for (const [f, t] of Object.entries(x.files || {})) fs.writeFileSync(path.join(process.argv[2], f), t);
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
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...a], { encoding: 'utf8', env: { ...process.env, REVISING_SKILL_WRITING_RULE_SKILL_DIR: c.dir } });
const SET = ['--set', '変更の内容=観点を直して', '--set', '規約の一式のフォルダ=.claude/rules/skill-writing', '--set', 'スキルのフォルダ=.claude/skills', '--set', '設計書のパス=docs/設計書.md'];
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const outOf = (r) => JSON.parse(r.stdout);
const INPUTS = JSON.stringify({ 規約の一式のパス: { 規約集: 'a.md', 雛形の規約集: 'b.md', 雛形: 'c.md', 完成例: 'd.md' }, '規約集 rule-writing-rule のパス': '/w/rules/rule-writing/rule-writing-rule.md' });

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 5);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('2-4 は一時フォルダと 2 つのフォルダを渡し、入力の一覧の値を出して 3-1 で止まる', () => {
  const c = setup({ 'find-rule-set.mjs': [{ code: 0, files: { '入力の一覧.json': INPUTS } }] });
  const r = run(c, '2-4', ...SET);
  assert.equal(r.status, 0, r.stderr);
  const o = outOf(r);
  assert.equal(o['次の step'], '3-1');
  assert.deepEqual(calls(c)[0].args, [c.work, '.claude/rules/skill-writing', '.claude/skills']);
  assert.equal(o.値.規約の一式のパス.規約集, 'a.md');
  assert.equal(o.値['規約集 rule-writing-rule のパス'], '/w/rules/rule-writing/rule-writing-rule.md');
});

test('3-5 は 3-6 で止まり、3-7 は文面を欄「表示」に出して 3-8 で止まる', () => {
  const c = setup({ 'find-references.mjs': [{ code: 0 }], 'show-plan.mjs': [{ code: 0, stdout: '**変更の案**\n- 前の文: なし\n' }] });
  assert.equal(outOf(run(c, '3-5', ...SET))['次の step'], '3-6');
  const o = outOf(run(c, '3-7'));
  assert.equal(o['次の step'], '3-8');
  assert.deepEqual(o.表示, ['**変更の案**', '- 前の文: なし']);
  assert.deepEqual(calls(c)[1].args, [c.work, '観点を直して']);
});

test('4-1 は承認がないとき --承認 を付けず、終了コード 4 で 3-8 に戻り、承認があるとき --承認 を付けて書く一覧と変更なしのファイルを出し 4-2 で止まる', () => {
  const list = [{ 書く先: '/w/a.md', 中身: '/t/書く中身/001/a.md' }];
  const c = setup({ 'apply-change.mjs': [{ code: 4, stdout: 'a.md\n' }, { code: 0, files: { '書き換えの結果.json': JSON.stringify({ 書く一覧: list, 変更なし: ['b.md'] }) } }] });
  assert.equal(outOf(run(c, '4-1', ...SET))['次の step'], '3-8');
  const o = outOf(run(c, '4-1', '--set', '承認=この案で反映する'));
  assert.equal(o['次の step'], '4-2');
  assert.deepEqual(o.値.書く一覧, list);
  assert.deepEqual(o.値.変更なしのファイル, ['b.md']);
  assert.deepEqual(calls(c).map((x) => x.args), [[c.work, 'docs/設計書.md'], [c.work, 'docs/設計書.md', '--承認']]);
});

test('4-3 は一時フォルダを渡して確かめ、0 のとき 4-4 で止まり、1 のとき中止の 2 行を写す', () => {
  const c = setup({ 'check-written.mjs': [{ code: 0 }, { code: 1, stderr: '理由: /w/a.md の中身が、書く中身と違う。\nユーザーが次にすること: 元に戻す。\n' }] });
  assert.equal(outOf(run(c, '4-3', ...SET))['次の step'], '4-4');
  assert.deepEqual(calls(c)[0].args, [c.work]);
  const r = run(c, '4-3');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: \/w\/a\.md の中身が、書く中身と違う。$/m);
});

test('スクリプトが 0 と行き先のある終了コードのほかで終わったときは、標準エラーの 2 行を写して中止する', () => {
  const c = setup({ 'find-references.mjs': [{ code: 1, stderr: '理由: a を検索できない。\nユーザーが次にすること: 権限を確かめる。\n' }] });
  const r = run(c, '3-5', ...SET);
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: a を検索できない。\nユーザーが次にすること: 権限を確かめる。$/m);
});

test('値が足りないときと、SKILL.md の step の番号を渡したときは、終了コード 2 で止まる', () => {
  const c = setup({});
  const r = run(c, '2-4', '--set', '変更の内容=x');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: 規約の一式のフォルダ。/);
  assert.equal(run(c, '3-6').status, 2);
});
