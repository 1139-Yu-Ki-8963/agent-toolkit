#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、続けて実行して SKILL.md の step で止まること、渡された値を引数にすること、step 2-4 の出力と、step 3-2 の表示のあとに step 3-3 の書き換えの有無と書く一覧を値に入れ、step 3-3 の終了コード 4 で 3-4、3 で 5-1 に止まること、step 4-2 に書く一覧のファイルを渡すこと、表示を欄「表示」に入れること、中止の 2 行を写すこと、呼び出しの誤りと、足りない値と、形に合わない値で終了コード 2 になること、リンクを通ったパスで実行しても動くことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の next.mjs、2 つ上の SKILL.md と assets/手順の進め方/流れ.md と references/手順の進め方の値.schema.json と、.tools/ の Ajv 一式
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
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'next.mjs');
const skill = path.join(here, '..', '..');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'next-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// step の見出しの行だけから番号を取り、本文の中の step の番号を数えないように、行の頭から比べる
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
  const dir = path.join(root, 'skills', 'fixing-test-plan');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const d of Object.values(STEPS)) fs.writeFileSync(path.join(dir, 'scripts', d.script), FAKE);
  fs.writeFileSync(path.join(dir, 'behavior.json'), JSON.stringify(behavior));
  const work = path.join(root, 'work'); fs.mkdirSync(work);
  return { dir, work, root };
};
const run = (c, step, ...a) => spawnSync(process.execPath, [script, c.work, step, ...a], { encoding: 'utf8', env: { ...process.env, FIXING_TEST_PLAN_SKILL_DIR: c.dir } });
const SET = ['--set', '判定の記録のパス=skills/x/tests/1/判定の記録.md', '--set', '直すケースの番号=3、5', '--set', 'テスト計画書のパス=ユーザーのチャット入力にない'];
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 6);
  // 書いた順の違いを食い違いとしないために、両方を並べ替えて比べる
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('2-4、2-5、2-6 を続けて実行し、確定した依頼の 3 つの値と一時フォルダを渡し、step 2-4 の出力を値に入れて 2-7 で止まる', { skip: AJV_SKIP }, () => {
  const c = setup({ 'read-judgment-record.mjs': [{ code: 0, stdout: '{"テスト計画書のパス":"p.md","テスト計画書の絶対パス":"/w/p.md","テスト対象のスキルのフォルダの絶対パス":"/w/s","読むファイルの一覧":["/w/p.md","/w/s/SKILL.md"]}\n' }] });
  const r = run(c, '2-4', ...SET);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '2-7');
  assert.deepEqual(calls(c).map((x) => [x.name, x.args]), [
    ['read-judgment-record.mjs', [c.work, 'skills/x/tests/1/判定の記録.md', '3、5', 'ユーザーのチャット入力にない']],
    ['read-test-plan.mjs', [c.work]],
    ['read-run-records.mjs', [c.work]],
  ]);
  assert.equal(values(c)['テスト計画書のパス'], 'p.md');
  assert.equal(outOf(r)['値']['テスト対象のスキルのフォルダの絶対パス'], '/w/s');
  assert.deepEqual(outOf(r)['値']['読むファイルの一覧'], ['/w/p.md', '/w/s/SKILL.md']);
});

test('3-2 は表示を欄「表示」に入れ、続けて 3-3 が終了コード 4 で書き換えの有無と書く一覧を値に入れて 3-4 で止まり、4-2 は書く一覧のファイルを渡して 5-1 で止まる', { skip: AJV_SKIP }, () => {
  const list = [{ 書くパス: '/w/p.md', 一時フォルダの中のパス: '/t/書く中身/テスト計画書.md' }];
  const c = setup({
    'show-plan.mjs': [{ code: 0, stdout: '**ケース 3**\n- 期待する結果の前: a\n\nユーザーに見せる一覧: なし\n' }],
    'write-test-plan.mjs': [{ code: 4, stdout: JSON.stringify({ 書き換えの有無: '書く', 書く一覧: list, 上書き: ['/w/p.md'], 変更なし: [] }) + '\n' }],
  });
  const r1 = run(c, '3-2');
  assert.equal(outOf(r1)['次の step'], '3-4');
  assert.deepEqual(outOf(r1)['表示'], ['**ケース 3**', '- 期待する結果の前: a', 'ユーザーに見せる一覧: なし']);
  assert.deepEqual(calls(c).map((x) => [x.name, x.args]), [['show-plan.mjs', [c.work]], ['write-test-plan.mjs', [c.work]]]);
  assert.equal(values(c)['書き換えの有無'], '書く');
  assert.deepEqual(outOf(r1)['値']['書く一覧'], list);
  const r3 = run(c, '4-2');
  assert.equal(r3.status, 0, r3.stderr);
  assert.equal(outOf(r3)['次の step'], '5-1');
  assert.deepEqual(calls(c)[2], { name: 'check-written-files.mjs', args: [path.join(c.work, '書く一覧.json')] });
});

test('3-3 が終了コード 3(中身が同じ)のときは、書き換えの有無を「変更なし」、書く一覧を 0 件にして 5-1 で止まる', { skip: AJV_SKIP }, () => {
  const c = setup({ 'write-test-plan.mjs': [{ code: 3, stdout: JSON.stringify({ 書き換えの有無: '変更なし', 書く一覧: [], 上書き: [], 変更なし: ['/w/p.md'] }) + '\n' }] });
  const r = run(c, '3-2');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '5-1');
  assert.equal(values(c)['書き換えの有無'], '変更なし');
  assert.deepEqual(values(c)['書く一覧'], []);
});

test('スクリプトが中止したときは、標準エラーの 2 行を写して終了コード 1', { skip: AJV_SKIP }, () => {
  const c = setup({ 'read-judgment-record.mjs': [{ code: 1, stderr: '理由: x.md を読めない。\nユーザーが次にすること: 判定の記録のパスを確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '2-4', ...SET);
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: x\.md を読めない。\nユーザーが次にすること: /);
});

test('--set の値が足りないときと、SKILL.md の step の番号と、一時フォルダがないときは終了コード 2', { skip: AJV_SKIP }, () => {
  const c = setup({});
  const r = run(c, '2-4', '--set', '判定の記録のパス=a.md');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: 直すケースの番号/);
  assert.match(r.stderr, /\n理由: 足りない値: 直すケースの番号.*\nユーザーが次にすること: --set 直すケースの番号=/);
  assert.equal(run(c, '3-1').status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(tmp, 'ない'), '3-1']).status, 2);
});

test('形にない名前の値を --set で渡したときは、値のファイルを書かずに終了コード 2', { skip: AJV_SKIP }, () => {
  const c = setup({});
  const r = run(c, '2-4', '--set', 'ない名前=x');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /\/ない名前: 形にない欄がある/);
  assert.equal(fs.existsSync(path.join(c.work, '手順の進め方の値.json')), false);
});

test('リンクを通ったパスで実行しても、呼び出しの誤りを終了コード 2 で出す', () => {
  const link = path.join(tmp, 'link');
  // Windows では、フォルダのシンボリックリンクに管理者の権限が要るので、権限の要らない junction で作る
  fs.symlinkSync(skill, link, 'junction');
  const r = spawnSync(process.execPath, [path.join(link, 'scripts', 'next.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^呼び出しの誤り: /);
});
