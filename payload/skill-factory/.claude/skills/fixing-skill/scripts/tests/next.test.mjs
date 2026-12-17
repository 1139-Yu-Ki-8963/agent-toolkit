#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、終了コードで行き先を分けて SKILL.md の step で止まること、会話の中の指摘の一覧のファイルを渡すこと、承認の値で --承認 を付けること、書くファイルの一覧と戻すファイルの一覧を値にすること、表示を欄「表示」に出すこと、中止の 2 行を写すこと、足りない値で終了コード 2 になることと、架空のスキルで本物のスクリプトを流したときに、スクリプトがスキルのファイルを書かず、書き込みが step 4-6 と 4-12 だけで起きることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の next.mjs と、next.mjs が流す 1 つ上のスクリプト、2 つ上の SKILL.md と assets/手順の進め方/流れ.md と references/スキルの修正の決まり.md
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
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...a], { encoding: 'utf8', env: { ...process.env, FIXING_SKILL_SKILL_DIR: c.dir } });
const SET = (src = 'skills/memo/依頼の一覧.md') => ['--set', `出どころの文書=${src}`, '--set', '対象のスキルのフォルダ=skills/memo'];
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const outOf = (r) => JSON.parse(r.stdout);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 12);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('2-7 は終了コード 0 で 3-1 を流して 3-2 で止まり、3 で 3-3 を流して 3-4 で止まる', () => {
  const a = setup({ 'read-source.mjs': [{ code: 0, stdout: '出どころの種類: ユーザーの依頼の一覧\n' }] });
  const r = run(a, '2-7', ...SET());
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-2');
  assert.deepEqual(calls(a).map((x) => x.name), ['read-source.mjs', 'find-quotes.mjs']);
  assert.deepEqual(calls(a)[0].args, ['skills/memo/依頼の一覧.md', 'skills/memo', a.work, 'skills/memo/依頼の一覧.md']);
  const b = setup({ 'read-source.mjs': [{ code: 3, stdout: '出どころの種類: 判定の記録\n' }], 'make-prompt.mjs': [{ code: 0 }] });
  const r2 = run(b, '2-7', ...SET('会話の中の指摘の一覧'));
  assert.equal(outOf(r2)['次の step'], '3-4');
  assert.equal(calls(b)[0].args[0], path.join(b.work, '会話の中の指摘の一覧.md'));
  assert.deepEqual(calls(b)[1].args, ['sort', b.work, 'skills/memo']);
});

test('4-3 は承認の文面を欄「表示」に出して 4-4 で止まり、4-5 は承認がなければ 4-4、あれば --承認 を付けて書くファイルの一覧を値にし、ファイルを書く 4-6 で止まる', () => {
  const c = setup({ 'show-fix-plan.mjs': [{ code: 0, stdout: '**1 の不合格を直すために、memo を直す承認を求めます**\n- 止まっていること: この直しの承認待ち\n' }], 'apply-fixes.mjs': [{ code: 4, stdout: '上書きするファイル: skills/memo/SKILL.md\n' }, { code: 0, stdout: '書くファイル: /t/書く中身/SKILL.md → /w/skills/memo/SKILL.md\n書く: 1 件、変更なし: 0 件、断った指摘: 0 件\n' }] });
  const r = run(c, '4-3', ...SET());
  assert.equal(outOf(r)['次の step'], '4-4');
  assert.deepEqual(outOf(r).表示, ['**1 の不合格を直すために、memo を直す承認を求めます**', '- 止まっていること: この直しの承認待ち']);
  const r2 = run(c, '4-5');
  assert.equal(outOf(r2)['次の step'], '4-4');
  assert.equal('書くファイルの一覧' in outOf(r2).値, false);
  const r3 = run(c, '4-5', '--set', '承認=すべて');
  assert.equal(outOf(r3)['次の step'], '4-6');
  assert.deepEqual(outOf(r3).値.書くファイルの一覧, [{ 書く中身: '/t/書く中身/SKILL.md', 書く先: '/w/skills/memo/SKILL.md' }]);
  const all = calls(c);
  assert.deepEqual(all.at(-1).args.slice(-2), ['--承認', 'すべて']);
  assert.equal(all.at(-1).name, 'apply-fixes.mjs');
});

test('4-7 は書く中身で確かめて 4-8 から 4-11 まで流し、戻すファイルの一覧を値にして 4-12 で止まり、4-13 は戻す中身で確かめて 5-1 で止まる', () => {
  const c = setup({ 'split-diff.mjs': [{ code: 3 }], 'revert-fixes.mjs': [{ code: 0, stdout: '戻す直し: 0 件、書く: 0 件、判定が割れた差分: 0 件\n' }] });
  const r = run(c, '4-7', ...SET());
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '4-12');
  assert.deepEqual(outOf(r).値.戻すファイルの一覧, []);
  assert.deepEqual(calls(c).map((x) => x.name), ['check-written.mjs', 'split-diff.mjs', 'revert-fixes.mjs']);
  assert.equal(calls(c)[0].args.at(-1), '書く中身');
  const r2 = run(c, '4-13');
  assert.equal(outOf(r2)['次の step'], '5-1');
  assert.equal(calls(c).at(-1).args.at(-1), '戻す中身');
});

test('スクリプトが中止したときは、標準エラーの 2 行を写して終了コード 1', () => {
  const c = setup({ 'copy-skill.mjs': [{ code: 1, stderr: '理由: skills/memo の写しを一時フォルダに作れない。\nユーザーが次にすること: 一時フォルダの権限と空きを確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '4-1', ...SET());
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: skills\/memo の写しを一時フォルダに作れない。\nユーザーが次にすること: /);
});

// 架空のスキルで、本物のスクリプトを next.mjs で流し、直しを入れて戻す流れの中で、スクリプトがスキルのファイルを書かず、
// 書き込みが SKILL.md の step 4-6 と 4-12(ファイルを書くツール)だけで起きることを確かめる。ファイルを書くツールの代わりに、テストが書く中身を写す
test('本物のスクリプトで直しを入れて戻す流れでは、スクリプトはスキルのファイルを書かず、書き込みは step 4-6 と 4-12 だけで起きる', () => {
  const root = path.join(tmp, 'real');
  const work = path.join(root, 'work');
  const target = path.join(root, 'skills', 'summarizing-logs');
  fs.mkdirSync(path.join(target, 'references'), { recursive: true });
  fs.mkdirSync(work);
  const ORIGINAL = { 'SKILL.md': '# ログの要約\n\n- 扱わない依頼: ログファイルを書き換える依頼\n', 'references/決まり.md': '実行者は、ERROR を含む行を数える。\n' };
  for (const [f, t] of Object.entries(ORIGINAL)) fs.writeFileSync(path.join(target, f), t);
  const now = () => Object.fromEntries(Object.keys(ORIGINAL).map((f) => [f, fs.readFileSync(path.join(target, f), 'utf8')]));
  fs.writeFileSync(path.join(work, '仕分けの結果.json'), JSON.stringify({ 出どころの種類: 'ユーザーの依頼の一覧', 指摘: [
    { 番号: '1', 種類: 'ユーザーの依頼', 直す理由: '扱わない依頼を追加する', 変わる動き: 'なし' },
    { 番号: '2', 種類: 'ユーザーの依頼', 直す理由: 'WARN も数える', 変わる動き: '5 チャットに出す表示の中身' },
  ] }));
  fs.writeFileSync(path.join(work, '直しの記録.json'), JSON.stringify({ 直し: [
    { 指摘の番号: '1', ファイル: 'SKILL.md', 前の文: '- 扱わない依頼: ログファイルを書き換える依頼', 後の文: '- 扱わない依頼: ログファイルを書き換える依頼、2 本以上のログの要約', '直した step の番号': '2-1', 'step の変更': 'なし' },
    { 指摘の番号: '2', ファイル: 'references/決まり.md', 前の文: '実行者は、ERROR を含む行を数える。', 後の文: '実行者は、ERROR と WARN を含む行を数える。', '直した step の番号': '3-1', 'step の変更': 'なし' },
  ] }));
  const real = (step, ...a) => spawnSync(process.execPath, [script, work, step, ...a], { encoding: 'utf8', cwd: root });
  // ファイルを書くツールの代わり: 書く中身の全文を、書く先にそのまま写す
  const writeTool = (list) => { for (const x of list) fs.writeFileSync(x.書く先, fs.readFileSync(x.書く中身, 'utf8')); };

  const r1 = real('4-1', '--set', '出どころの文書=依頼の一覧.md', '--set', `対象のスキルのフォルダ=${target}`);
  assert.equal(outOf(r1)['次の step'], '4-2', r1.stderr);
  const r2 = real('4-5', '--set', '承認=すべて');
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(outOf(r2)['次の step'], '4-6');
  assert.deepEqual(now(), ORIGINAL, 'step 4-5 のスクリプトは、スキルのファイルを書かない');
  const writes = outOf(r2).値.書くファイルの一覧;
  assert.deepEqual(writes.map((x) => path.relative(target, x.書く先)).sort(), ['SKILL.md', path.join('references', '決まり.md')]);

  // step 4-6 を飛ばして 4-7 を流すと、書いたファイルが書く中身と違うので中止する
  const skipped = real('4-7');
  assert.equal(skipped.status, 1);
  assert.match(skipped.stderr, /^理由: .*の中身が、.*書く中身 の同じ相対パスのファイルと違う。/);

  writeTool(writes); // step 4-6
  const r3 = real('4-7');
  assert.equal(r3.status, 0, r3.stderr);
  assert.equal(outOf(r3)['次の step'], '4-10');
  const verdict = (a, b) => `| ファイルのパス | 差分の番号 | 判定 | 理由 |\n|---|---|---|---|\n| SKILL.md | 1 | ${a} | なし |\n| references/決まり.md | 2 | ${b} | 承認の外 |\n`;
  for (const k of [1, 2]) fs.writeFileSync(path.join(work, `戻す直しの判定者の返り値-${k}.md`), verdict('残す', '戻す')); // step 4-10
  const fixed = now();
  const r4 = real('4-11');
  assert.equal(r4.status, 0, r4.stderr);
  assert.equal(outOf(r4)['次の step'], '4-12');
  assert.deepEqual(now(), fixed, 'step 4-11 のスクリプトは、スキルのファイルを書かない');
  const reverts = outOf(r4).値.戻すファイルの一覧;
  assert.deepEqual(reverts.map((x) => path.relative(target, x.書く先)), [path.join('references', '決まり.md')]);

  writeTool(reverts); // step 4-12
  const r5 = real('4-13');
  assert.equal(r5.status, 0, r5.stderr);
  assert.equal(outOf(r5)['次の step'], '5-1');
  assert.deepEqual(now(), { 'SKILL.md': '# ログの要約\n\n- 扱わない依頼: ログファイルを書き換える依頼、2 本以上のログの要約\n', 'references/決まり.md': ORIGINAL['references/決まり.md'] });
});

test('--set の値が足りないときと、SKILL.md の step の番号と、一時フォルダがないときは終了コード 2', () => {
  const c = setup({});
  const r = run(c, '2-7');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: 出どころの文書/);
  assert.equal(run(c, '3-2').status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない'), '2-7']).status, 2);
});
