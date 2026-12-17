#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、SKILL.md の表で使う step が 3-5 の行がちょうど 10 行あることと、偽のスクリプトを持つ一時のスキルのフォルダで、step 3-2 から 3-5 を続けて SKILL.md の step 3-6 で止まり、値と写しの指摘とスクリプトの指摘を書くこと、中止の 2 行を出すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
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
import { STEPS, scriptsOfStep } from '../next.mjs';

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
const CHECKERS = ['check-a.mjs', 'check-b.mjs'];
const FAKE_SKILL = [
  '# 偽のスキル', '', '## 使用するスクリプト', '', '| パス | 役割 | 使う step |', '|---|---|---|',
  '| `scripts/check-a.mjs` | a を確かめる | 3-5 |', '| `scripts/check-b.mjs` | b を確かめる | 3-5 |', '| `scripts/other.mjs` | ほか | 3-9 |', '',
  '```text', '| `scripts/check-c.mjs` | コードブロックの中の行 | 3-5 |', '```', '',
].join('\n');
let count = 0;
const setup = (behavior) => {
  const root = path.join(tmp, `case-${++count}`);
  const dir = path.join(root, 'skill');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const name of ['resolve-real-path.mjs', 'list-target-files.mjs', 'compare-common-rules.mjs', ...CHECKERS]) fs.writeFileSync(path.join(dir, 'scripts', name), FAKE);
  fs.writeFileSync(path.join(dir, 'SKILL.md'), FAKE_SKILL);
  fs.writeFileSync(path.join(dir, 'behavior.json'), JSON.stringify(behavior));
  const work = path.join(root, 'work'); fs.mkdirSync(work);
  return { dir, work };
};
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...a], { encoding: 'utf8', env: { ...process.env, CHECKING_SKILL_WITH_TEMPLATE_SKILL_DIR: c.dir } });
const SET = ['--set', '対象のスキルのフォルダ=skills/summarizing-logs'];
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const read = (c, name) => fs.readFileSync(path.join(c.work, name), 'utf8');
const outOf = (r) => JSON.parse(r.stdout);
const RESOLVED = { 'resolve-real-path.mjs': [{ code: 0, stdout: '/w/skills/summarizing-logs\n/real/summarizing-logs\n' }] };
const LISTED = { 'list-target-files.mjs': [{ code: 0, stdout: '/w/skills/summarizing-logs/SKILL.md\n/w/skills/summarizing-logs/scripts/a.mjs\n' }] };

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 4);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  assert.ok(inSkill.has('3-6'), 'step 3-5 の行き先 3-6 が SKILL.md にある');
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next ?? {})) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('このスキルの SKILL.md の「使用するスクリプト」の表で、使う step が 3-5 の行は 10 行で、どれも scripts/ にあり、手順の進め方のスクリプトが 3-5 で読む番号と同じ', () => {
  const names = scriptsOfStep(path.join(skill, 'SKILL.md'), '3-5');
  assert.equal(names.length, 10, names.join('、'));
  for (const name of names) assert.ok(fs.existsSync(path.join(skill, 'scripts', name)), `scripts/${name} がない`);
  assert.equal(new Set(names).size, 10, '同じスクリプトの行が 2 つない');
});

test('3-2 から 3-5 を続けて実行し、SKILL.md の step 3-6 で止まり、値と写しの指摘とスクリプトの指摘を書く', () => {
  const c = setup({
    ...RESOLVED, ...LISTED,
    'compare-common-rules.mjs': [{ code: 1, stdout: '| 全スキル共通の決まり | 章のコードブロックの中身 | x:3 | 違う |\n' }],
    'check-a.mjs': [{ code: 0 }],
    'check-b.mjs': [{ code: 1, stdout: '| 雛形の本文 | 行 | x:1 | 違う |\n| 雛形の本文 | 行 2 | x:2 | 違う |\n' }],
  });
  const r = run(c, '3-2', ...SET);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-6');
  const cs = calls(c);
  assert.deepEqual(cs.map((x) => x.name), ['resolve-real-path.mjs', 'list-target-files.mjs', 'compare-common-rules.mjs', 'check-a.mjs', 'check-b.mjs'], 'コードブロックの中の行と、使う step が違う行のスクリプトは実行しない');
  assert.deepEqual(cs[0].args, ['skills/summarizing-logs', '--skill-folder']);
  assert.deepEqual(cs[1].args, ['/w/skills/summarizing-logs'], '対象のファイルの一覧は、リンクのままの絶対パスで作る');
  assert.deepEqual(cs[2].args, [path.join(c.dir, '..', '..', 'rules', 'skill-writing', 'skill-template', 'skill-template.md'), '/real/summarizing-logs']);
  assert.deepEqual(cs[3].args, ['/real/summarizing-logs/SKILL.md']);
  const v = values(c);
  assert.equal(v['対象のスキルの実体のパス'], '/real/summarizing-logs');
  assert.deepEqual(v['対象のファイルの一覧'], ['/w/skills/summarizing-logs/SKILL.md', '/w/skills/summarizing-logs/scripts/a.mjs']);
  assert.equal(read(c, '写しの指摘.md'), '| 全スキル共通の決まり | 章のコードブロックの中身 | x:3 | 違う |\n');
  assert.equal(read(c, 'スクリプトの指摘.md'), '| 雛形の本文 | 行 | x:1 | 違う |\n| 雛形の本文 | 行 2 | x:2 | 違う |\n');
});

test('指摘がないときは、写しの指摘とスクリプトの指摘を空のファイルにする', () => {
  const c = setup({ ...RESOLVED, ...LISTED });
  const r = run(c, '3-2', ...SET);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(c, '写しの指摘.md'), '');
  assert.equal(read(c, 'スクリプトの指摘.md'), '');
});

test('理由の行を出さないスクリプトが止まったときは、step ごとの中止の 2 行を出す', () => {
  const c = setup({ ...RESOLVED, 'list-target-files.mjs': [{ code: 2, stderr: '読めない\n' }] });
  const r = run(c, '3-2', ...SET);
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: \/w\/skills\/summarizing-logs の下のファイルの一覧を作れない\(読めない\)。\nユーザーが次にすること: /);
});

test('使う step が 3-5 のスクリプトが 0 と 1 でない終了コードで終わったときは、そのスクリプトの名前で中止する', () => {
  const c = setup({ ...RESOLVED, ...LISTED, 'check-a.mjs': [{ code: 2, stderr: 'SKILL.md がない\n' }] });
  const r = run(c, '3-2', ...SET);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: scripts\/check-a.mjs の実行を終えられない\(SKILL.md がない\)。\nユーザーが次にすること: /);
  assert.ok(!calls(c).some((x) => x.name === 'check-b.mjs'), '止まったあとのスクリプトは実行しない');
});

test('理由の行を出すスクリプトが止まったときは、その 2 行を写す', () => {
  const c = setup({ 'resolve-real-path.mjs': [{ code: 1, stderr: '理由: x/SKILL.md がない。\nユーザーが次にすること: スキルのフォルダのパスを確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '3-2', ...SET);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: x/SKILL.md がない。\nユーザーが次にすること: スキルのフォルダのパスを確かめてから、もう一度実行する。\n');
});

test('値が足りないときと、SKILL.md の step と流れ.md にない番号を渡したときは、終了コード 2', () => {
  const c = setup({});
  const r = run(c, '3-2');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: 対象のスキルのフォルダ/);
  assert.equal(run(c, '3-6', ...SET).status, 2);
  assert.equal(run(c, '9-9', ...SET).status, 2);
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});
