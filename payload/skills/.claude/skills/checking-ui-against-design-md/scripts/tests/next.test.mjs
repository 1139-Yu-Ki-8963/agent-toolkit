#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、確定した入力.json と画面のファイルと当てる節の組.json と照合/ から引数を作って続けて実行し、SKILL.md の step で止まること、終了コードと調べ直しかで行き先を分けること、値を次の step に渡すこと、スクリプトの中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の next.mjs、2 つ上の SKILL.md と assets/手順の進め方/流れ.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { fullInput } from './helper.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// step の定義は、scripts/決まり/順に動かす.json の行 next
const STEPS = JSON.parse(fs.readFileSync(new URL('../決まり/順に動かす.json', import.meta.url), 'utf8')).next.流れ.step;
const destinations = (d) => Object.values(d.次).flatMap((to) => (typeof to === 'string' ? [to] : to.表 ? Object.values(to.表) : [to.空, to.ほか, to.次].filter(Boolean)));

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/shared', '順に動かす.mjs');
const skill = path.join(here, '..', '..');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'next-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));

// 「### step <番号> 」の見出しから、step の番号を読む。
const headings = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/^### step (\d+-\d+) /gm)].map((m) => m[1]);

// 偽のスクリプト(.js は CommonJS、.mjs は ES モジュールの頭の行を持つ)は、受けた引数を <スキル>/calls.jsonl に 1 行ずつ追加し、<スキル>/behavior.json の、スクリプトの名前の配列の n 回目の {stdout, stderr, code} を返す
const FAKE_HEAD = { cjs: "const fs = require('fs'); const path = require('path');", esm: "import fs from 'node:fs'; import path from 'node:path';" };
const FAKE = `
const dir = process.argv[1].slice(0, process.argv[1].lastIndexOf('/scripts/')).replace(/共通$/, 'skill'); const base = path.basename(process.argv[1]); const name = /^(書き出す|確かめる)/.test(base) ? path.basename(process.argv[2]) : base; // 共有のプログラムは、流す決まりの .sql の名前で分ける
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ name, args: process.argv.slice(2) }) + '\\n');
const b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8'));
const cf = path.join(dir, 'count-' + name.replaceAll('/', '-') + '.txt'); const n = fs.existsSync(cf) ? Number(fs.readFileSync(cf, 'utf8')) : 0; fs.writeFileSync(cf, String(n + 1));
const list = b[name] || []; const x = list[Math.min(n, list.length - 1)] || { code: 0 };
if (x.stdout) process.stdout.write(x.stdout); if (x.stderr) process.stderr.write(x.stderr); process.exit(x.code || 0);
`;
let count = 0;
// compare-findings.mjs が標準出力に出す件数。欄を替えて使う
const COUNTS = { fixed: [], out_of_range: [], not_fix: [], not_fix_other_rule: [], rule_removed: [], new: [], new_on_fixed_lines: [], new_on_other_lines: [], remaining: [], remaining_count: 0 };
const INPUT = (root, extra = {}) => fullInput({
  'DESIGN.md のパス': `${root}/app/DESIGN.md`, 調べる範囲: 'src', '画面のパスの一覧': [], プロジェクトのフォルダ: `${root}/app`, 結果のフォルダ: `${root}/res`, 書く先のフォルダ: `${root}/res`,
  調べ直しか: '最初の照合', '前の回の一覧の json': null, ...extra,
});
const setup = (behavior, input = {}) => {
  const root = path.join(base, `case-${++count}`);
  const dir = path.join(root, 'skill');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const d of Object.values(STEPS)) { const f = path.join(dir, 'scripts', d.動かす); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, (d.動かす.endsWith('.mjs') ? FAKE_HEAD.esm : FAKE_HEAD.cjs) + '\n' + FAKE); }
  fs.writeFileSync(path.join(dir, 'behavior.json'), JSON.stringify(behavior));
  const tmp = path.join(root, 'tmp');
  fs.mkdirSync(path.join(tmp, '照合'), { recursive: true });
  fs.writeFileSync(path.join(tmp, '確定した入力.json'), JSON.stringify(INPUT(root, input)));
  fs.writeFileSync(path.join(tmp, '画面のファイルと当てる節の組.json'), JSON.stringify([{ file: `${root}/app/src/a.tsx`, sections: ['Colors'] }]));
  fs.writeFileSync(path.join(tmp, 'CSSの変数.json'), JSON.stringify({ root: `${root}/app`, insert_target: 'src/global.css', vars: {} }));
  for (const n of ['1-2.json', '1-1.json']) fs.writeFileSync(path.join(tmp, '照合', n), '[]');
  return { dir, tmp, root };
};
const run = (c, step, ...a) => spawnSync(process.execPath, [script, 'next', c.tmp, step, ...a], { encoding: 'utf8', env: { ...process.env, CHECKING_UI_AGAINST_DESIGN_MD_SKILL_DIR: c.dir } });
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.tmp, '手順の進め方の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);
const ran = (r) => outOf(r)['実行したコマンド'].map((x) => [x.step, x.終了コード]);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', { skip: AJV_SKIP }, () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 14);
  // 書いた順によらず、同じ集まりかを比べるため、並べ替える。
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', { skip: AJV_SKIP }, () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of destinations(d)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
  // 関数で行き先を決める step 6-6 と 8-7 の行き先も、どちらかにある
  for (const to of ['6-5', '6-7', '9-1', '9-6', '9-9']) assert.ok(STEPS[to] || inSkill.has(to), `行き先 ${to} が、どちらにもない`);
});

test('3-1 は確定した入力の書く先のフォルダと結果のフォルダを渡し、4-1 で止まる', { skip: AJV_SKIP }, () => {
  const c = setup({});
  const r = run(c, '3-1');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '4-1');
  assert.deepEqual(calls(c)[0].args, ['../references/結果のフォルダを作る.sql', `書く先:=${c.root}/res`, `結果:=${c.root}/res`, `スキル:=${c.dir}`]);
});

test('5-1 は、終了コード 0 なら一覧を値にして 5-2 で止まり、0 件の終了コード 1 ならスクリプトの中止の 2 行を写す', { skip: AJV_SKIP }, () => {
  let c = setup({ 'list-ui-files.js': [{ code: 0, stdout: '/a/x.tsx\n/a/y.css\n' }] });
  let r = run(c, '5-1');
  assert.equal(outOf(r)['次の step'], '5-2', r.stderr);
  assert.deepEqual(calls(c)[0].args, ['--root', `${c.root}/app`, '--range', 'src', '--inputs', path.join(c.tmp, '確定した入力.json')]);
  assert.deepEqual(values(c)['画面のファイルの一覧'], ['/a/x.tsx', '/a/y.css']);
  const zero = '理由: 範囲の中に、画面のファイルがありません。範囲: 変えたファイルだけ\nユーザーが次にすること: 画面のファイルがある範囲を書いて、もう一度依頼する。\n';
  c = setup({ 'list-ui-files.js': [{ code: 1, stderr: zero }] }, { 調べる範囲: '変えたファイルだけ' });
  r = run(c, '5-1');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.deepEqual(calls(c)[0].args, ['--root', `${c.root}/app`, '--changed', '--inputs', path.join(c.tmp, '確定した入力.json')]);
  assert.equal(r.stderr, zero);
});

test('5-3 は組の JSON のファイルを渡し、5-4 と続けて、置く先の CSS のファイルを値にして 5-5 で止まる', { skip: AJV_SKIP }, () => {
  const c = setup({});
  const r = run(c, '5-3');
  assert.deepEqual(ran(r), [['5-3', 0], ['5-4', 0]]);
  assert.equal(outOf(r)['次の step'], '5-5');
  assert.equal(calls(c)[0].args.at(-1), `${c.root}/app/src/a.tsx`);
  assert.equal(values(c)['置く先の CSS のファイル'], 'src/global.css');
});

test('6-4 は、終了コード 1 で形の崩れたレビュアーを標準エラーから値にして 6-5 で止まり、0 なら 6-7、7-1、8-1、8-2、8-3、8-4、8-5 と続けて 8-6 で止まり、8-4 の書いた行のパスを一覧のファイルにする', { skip: AJV_SKIP }, () => {
  let c = setup({ '返り値の確かめ.sql': [{ code: 1, stderr: `${'X'}/1-2.json: 項目 file がない。直し方: 直す\n` }] });
  let r = run(c, '6-4');
  assert.equal(outOf(r)['次の step'], '6-5', r.stderr);
  assert.deepEqual(values(c)['形の崩れたレビュアー'], [{ ファイル: 'X/1-2.json', 理由: '項目 file がない。直し方: 直す' }]);
  assert.equal(calls(c)[0].args.at(-1), `場所:=${path.join(c.tmp, '照合')}`);
  c = setup({ 'merge-findings.js': [{ code: 0, stdout: '{"total":3,"excluded":0,"dropped":0,"by_weight":{"直す":3,"できれば直す":0},"by_section":{"Colors":3}}\n' }], 'compare-findings.mjs': [{ code: 0, stdout: `${JSON.stringify({ ...COUNTS, remaining_count: 3 })}\n` }], 'HTMLを作る.mjs': [{ code: 0, stdout: '書いた: R/指摘の一覧.md\n書いた: R/指摘の一覧.html\n' }], 'check-written-files.mjs': [{ code: 0, stdout: '禁止語の確かめ: 飛ばした(textlint がない)\n確かめた: 3 ファイル\n' }] });
  r = run(c, '6-4');
  assert.deepEqual(ran(r), [['6-4', 0], ['6-7', 0], ['7-1', 0], ['8-1', 0], ['8-2', 0], ['8-3', 0], ['8-4', 0], ['8-5', 0]]);
  assert.equal(outOf(r)['次の step'], '8-6');
  assert.equal(values(c)['一覧のファイル'], 'R/指摘の一覧.html');
  assert.deepEqual(calls(c)[2].args, [c.tmp]);
  assert.ok(calls(c)[3].args.includes(`一時:=${c.tmp}`));
  assert.equal(values(c)['まとめた指摘'].total, 3);
  assert.deepEqual(values(c)['突き合わせた結果'], { ...COUNTS, remaining_count: 3 });
  assert.deepEqual(calls(c)[4].args.filter((a) => a.startsWith('指摘=/')), [`指摘=${path.join(c.tmp, '一覧の指摘.json')}`]);
  assert.equal(calls(c)[4].args.some((a) => a.startsWith('測った=/')), false);
});

test('6-6 は、--retried を付けて形の崩れたレビュアーのファイルだけを確かめ、1 回目の外れは 6-5 へ戻し、2 回目の外れで、スクリプトの中止の 2 行を写して中止する(起動し直すのは 2 回まで)', { skip: AJV_SKIP }, () => {
  const twice = '理由: レビュアーの返り値が、起動し直しても決めた形と違う(X/1-2.json: まだ違う)。\nユーザーが次にすること: 突き合わせの委任の指示文を確かめてから、もう一度依頼する。\n';
  const c = setup({ '返り値の確かめ.sql': [{ code: 1, stderr: `X/1-2.json: まだ違う\n${twice}` }] });
  let r = run(c, '6-6', '--set', '形の崩れたレビュアー=[{"ファイル":"X/1-2.json","理由":"r"}]');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '6-5');
  assert.equal(calls(c)[0].args.at(-1), `値=${path.join(c.tmp, '手順の進め方の値.json')}`);
  assert.equal(values(c)['起動し直した回数'], 1);
  r = run(c, '6-6');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.equal(r.stderr, twice);
});

test('調べ直しのときも、6-7 のあとは 7-1 で一時フォルダだけを渡し、前の回との突き合わせと一覧の JSON の書き込みを、同じ並びで行う', { skip: AJV_SKIP }, () => {
  const c = setup({ 'compare-findings.mjs': [{ code: 0, stdout: `${JSON.stringify({ ...COUNTS, fixed: [1] })}\n` }], 'HTMLを作る.mjs': [{ code: 0, stdout: '書いた: R/a.html\n' }] }, { 調べ直しか: '調べ直し', 書く先のフォルダ: 'R/調べ直し-2', '前の回の一覧の json': 'R/指摘の一覧.json', '画面のパスの一覧': ['http://localhost:3000/'] });
  fs.writeFileSync(path.join(c.tmp, '測った値.json'), '[]');
  const r = run(c, '6-7');
  assert.deepEqual(ran(r), [['6-7', 0], ['7-1', 0], ['8-1', 0], ['8-2', 0], ['8-3', 0], ['8-4', 0], ['8-5', 0]]);
  assert.deepEqual(calls(c)[1].args, [c.tmp]);
  assert.deepEqual(values(c)['突き合わせた結果'], { ...COUNTS, fixed: [1] });
  assert.ok(calls(c)[2].args.includes(`一時:=${c.tmp}`));
  assert.ok(calls(c)[3].args.includes(`測った=${path.join(c.tmp, '測った値.json')}`));
});

test('定義のない CSS の変数の案だけのとき(終了コード 5)は、6-4 は 6-5 へ、6-6 は 6-7 へ進む', { skip: AJV_SKIP }, () => {
  const c = setup({ '返り値の確かめ.sql': [{ code: 5, stderr: 'X/1-2.json: 1 件目の fix_after が、定義のない CSS の変数 --x を書く。直し方: 直す\n' }] });
  let r = run(c, '6-4');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '6-5');
  // 起動し直したあとも残る定義のない変数の案は、まとめるスクリプトが外すので、6-7 へ進む
  r = run(c, '6-6');
  assert.deepEqual(ran(r).slice(0, 2), [['6-6', 5], ['6-7', 0]]);
});

test('8-7 は、次に行うこと.sql の「次に行うこと」で、9-1、9-6、9-9 のどれかで止まり、直した行の番号を値にする', { skip: AJV_SKIP }, () => {
  for (const [todo, to] of [['指摘を直す', '9-1'], ['直した行を直す', '9-6'], ['終える', '9-9']]) {
    const c = setup({ '次に行うこと.sql': [{ code: 0, stdout: `${JSON.stringify({ 次に行うこと: todo, 直した行の番号: [4] })}\n` }] });
    const r = run(c, '8-7');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(outOf(r)['次の step'], to);
    assert.deepEqual(calls(c)[0].args.slice(-2), [`入力=${path.join(c.tmp, '確定した入力.json')}`, `結果=${path.join(c.tmp, '突き合わせた結果.json')}`]);
    assert.equal(values(c)['次に行うこと'], todo);
    assert.deepEqual(values(c)['直した行の番号'], [4]);
  }
});

test('--set の値の名前の書き違いと、決めた形と違う値は、step を実行せずに終了コード 2', { skip: AJV_SKIP }, () => {
  for (const bad of ['起動し直した回=1', '画面のファイルの一覧=x', '調べ直しか=たぶん']) {
    const c = setup({});
    const r = run(c, '3-1', '--set', bad);
    assert.equal(r.status, 2, bad);
    // 標準エラーの文に、外れた箇所か原因が出ることを確かめるため
    assert.match(r.stderr, /決めた形と違う/);
    assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
  }
});

test('スクリプトが中止の 2 行を出して止まると、その 2 行を写して終了コード 1 で中止する', { skip: AJV_SKIP }, () => {
  const c = setup({ 'merge-findings.js': [{ code: 2, stdout: '呼び出しの誤り: x\n', stderr: '理由: 呼び出しの誤り: x。\nユーザーが次にすること: 直す。\n' }] });
  const r = run(c, '6-7');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.equal(r.stderr, '理由: 呼び出しの誤り: x。\nユーザーが次にすること: 直す。\n');
});

test('SKILL.md の step の番号、足りない値、一時フォルダがないときは、終了コード 2', { skip: AJV_SKIP }, () => {
  const c = setup({});
  let r = run(c, '5-2');
  assert.equal(r.status, 2);
  r = run(c, '6-6');
  assert.equal(r.status, 2);
  // 足りない値の名前が、1 行目に出ることを確かめるため
  assert.match(r.stderr, /^足りない値: 形の崩れたレビュアー。/);
  fs.rmSync(path.join(c.tmp, '確定した入力.json'));
  r = run(c, '3-1');
  assert.equal(r.status, 2);
  // 足りない値の名前が、1 行目に出ることを確かめるため
  assert.match(r.stderr, /^足りない値: 書く先のフォルダ。/);
  r = spawnSync(process.execPath, [script, 'next', path.join(base, 'ない'), '3-1'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  r = run(c, '3-1', '--set', 'x');
  assert.equal(r.status, 2);
});
