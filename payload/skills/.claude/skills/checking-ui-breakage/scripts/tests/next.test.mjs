#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、続けて実行して SKILL.md の step で止まること、終了コードと標準出力の値(点検の道、欄 result)で行き先を分けること、値と表示を次の step に渡すこと、測る前に呼んだ step を持つことと捨てること、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の next.mjs、2 つ上の SKILL.md と assets/手順の進め方/流れ.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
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
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'next-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 文書の見出しにある step の番号を、並びのとおりに集めるため
const headings = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/^### step (\d+-\d+) /gm)].map((m) => m[1]);

// 偽のスクリプトは、受けた引数を <スキル>/calls.jsonl に 1 行ずつ追加し、<スキル>/behavior.json の、スクリプトの名前の配列の n 回目の {stdout, stderr, code} を返す
// .js のスクリプトは CommonJS で、.mjs のスクリプトは ES モジュールで読まれるので、頭の読み込みの行だけを分ける
const HEAD = { js: "const fs = require('fs'); const path = require('path');\n", mjs: "import fs from 'node:fs'; import path from 'node:path';\n" };
const FAKE = `
const dir = process.argv[1].slice(0, process.argv[1].lastIndexOf('/scripts/')).replace(/共通$/, 'skill'); const name = path.basename(process.argv[1]);
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ name, args: process.argv.slice(2), cwd: process.cwd() }) + '\\n');
const b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8'));
const cf = path.join(dir, 'count-' + name.replaceAll('/', '-') + '.txt'); const n = fs.existsSync(cf) ? Number(fs.readFileSync(cf, 'utf8')) : 0; fs.writeFileSync(cf, String(n + 1));
const list = b[name] || []; const x = list[Math.min(n, list.length - 1)] || { code: 0 };
if (x.stdout) process.stdout.write(x.stdout); if (x.stderr) process.stderr.write(x.stderr); process.exit(x.code || 0);
`;
let count = 0;
const setup = (behavior, route) => {
  const root = path.join(tmp, `case-${++count}`);
  const dir = path.join(root, 'skill');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const d of Object.values(STEPS)) { const f = path.join(dir, 'scripts', d.動かす); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, HEAD[d.動かす.endsWith('.mjs') ? 'mjs' : 'js'] + FAKE); }
  fs.writeFileSync(path.join(dir, 'behavior.json'), JSON.stringify(behavior));
  const work = path.join(root, 'work'); fs.mkdirSync(work);
  if (route) fs.writeFileSync(path.join(work, 'confirmed-input.json'), JSON.stringify({ 点検の道: route }));
  return { dir, work, root };
};
const run = (c, ...a) => spawnSync(process.execPath, [script, 'next', c.work, ...a], { encoding: 'utf8', cwd: c.root, env: { ...process.env, TESTING_UI_WITH_WORST_CASE_DATA_SKILL_DIR: c.dir } });
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);
const ran = (r) => outOf(r)['実行したコマンド'].map((x) => [x.step, x.終了コード]);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 19);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先(表の終了コードごとの行き先)は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of destinations(d)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
  // 関数で行き先を決める step の行き先も、どちらかにある
  for (const to of ['4-2', '4-5', '5-2', '6-1', '7-1', '6-2', '6-4', '8-6', '7-2', '7-3']) assert.ok(STEPS[to] || inSkill.has(to), `行き先 ${to} が、どちらにもない`);
});

test('3-1 は confirmed-request.json を渡して 3-2 で止まり、next.mjs を実行したフォルダで実行する', () => {
  const c = setup({});
  const r = run(c, '3-1', '--set', 'ツールのフォルダのパス=/s/.tools');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-2');
  assert.deepEqual(calls(c)[0].args, ['--collect', path.join(c.work, 'confirmed-request.json'), '--tmp', c.work]);
  assert.equal(fs.realpathSync(calls(c)[0].cwd), fs.realpathSync(c.root));
  assert.equal(values(c)['ツールのフォルダのパス'], '/s/.tools');
});

test('3-4 の終了コード 0 で、確定した入力を持ち、4-1 の表示を出して、点検の道が DB なら 4-2 で止まる', () => {
  const c = setup({ '書き出す.mjs': [{ code: 0, stdout: '{"点検の道":"DB"}\n' }], 'prepare-items-route.js': [{ code: 0, stdout: '雛形が新しい: screens/会員/adapter.ts\n' }] }, 'DB');
  const r = run(c, '3-4');
  assert.equal(r.status, 0, r.stderr);
  const o = outOf(r);
  assert.equal(o['次の step'], '4-2');
  assert.deepEqual(o['表示'], ['雛形が新しい: screens/会員/adapter.ts']);
  assert.deepEqual(o['値']['確定した入力'], { 点検の道: 'DB' });
  assert.deepEqual(calls(c)[0].args, ['決まり/まとめ.sql/confirm-write-to.sql', 'tmp:=' + c.work]);
});

test('3-4 の終了コード 5 で、書く先のパスの質問の文を持って 3-5 で止まる', () => {
  const c = setup({ '書き出す.mjs': [{ code: 5, stdout: '書く先のパスを教えてください。\n候補 1(推奨): src\n' }] });
  const r = run(c, '3-4');
  assert.equal(outOf(r)['次の step'], '3-5', r.stderr);
  assert.equal(values(c)['書く先のパスの質問の文'], '書く先のパスを教えてください。\n候補 1(推奨): src');
});

test('4-1 は点検の道が API なら 4-5 へ続けて、項目の候補の一覧を持って 4-6 で止まる', () => {
  const c = setup({ 'make-items.js': [{ code: 0, stdout: '項目の候補: email\n項目の候補: name\n' }] }, 'API');
  const r = run(c, '4-1');
  assert.deepEqual(ran(r), [['4-1', 0], ['4-5', 0]]);
  assert.equal(outOf(r)['次の step'], '4-6');
  assert.deepEqual(values(c)['項目の候補の一覧'], ['email', 'name']);
  assert.deepEqual(outOf(r)['表示'], []);
});

test('4-4 の終了コード 7 で、測る前に呼んだ step を 4-4 にし、理由の行の値を持って 6-4 で止まる', () => {
  const c = setup({ 'run-db-test.js': [{ code: 7, stdout: '回す: 調べて合わせる\n理由: ふだんの 1 行を読めない\n' }] });
  const r = run(c, '4-4');
  assert.equal(outOf(r)['次の step'], '6-4', r.stderr);
  assert.equal(values(c)['測る前に呼んだ step'], '4-4');
  assert.equal(values(c)['測る前に止まった理由'], 'ふだんの 1 行を読めない');
});

test('4-4 が終了コード 0 で終わると、4-4 の測る前に呼んだ step と理由を捨て、ほかの step の番号なら残す', () => {
  const c = setup({ 'run-db-test.js': [{ code: 0 }], 'make-items.js': [{ code: 0 }] });
  let r = run(c, '4-4', '--set', '測る前に呼んだ step=4-4', '--set', '測る前に止まった理由=x');
  assert.equal(outOf(r)['次の step'], '4-6', r.stderr);
  assert.equal(values(c)['測る前に呼んだ step'], undefined);
  assert.equal(values(c)['測る前に止まった理由'], undefined);
  assert.equal(outOf(r)['値']['測る前に呼んだ step'], null);
  r = run(c, '4-4', '--set', '測る前に呼んだ step=4-9', '--set', '測る前に止まった理由=y');
  assert.equal(values(c)['測る前に呼んだ step'], '4-9');
  // 空の値を --set で渡すと、その値を捨てる
  r = run(c, '4-4', '--set', '測る前に呼んだ step=');
  assert.equal(values(c)['測る前に呼んだ step'], undefined);
});

test('4-9 は、終了コード 0 で確認の文面を表示に出して 4-11 で、1 で記入の外れの一覧を持って 4-10 で止まる', () => {
  const c = setup({ '順に動かす.mjs': [{ code: 0, stdout: '**この表に入れる行**\n- members: 14 行\n' }, { code: 1, stdout: '外れ: kit.json の filter: ない\n進展なし: kit を 2 回直しても外れた\n' }] });
  let r = run(c, '4-9');
  assert.equal(outOf(r)['次の step'], '4-11', r.stderr);
  assert.deepEqual(outOf(r)['表示'], ['**この表に入れる行**', '- members: 14 行']);
  assert.deepEqual(calls(c)[0].args, ['check-db-kit', '--tmp', c.work, '--plan']);
  r = run(c, '4-9');
  assert.equal(outOf(r)['次の step'], '4-10');
  assert.deepEqual(values(c)['記入の外れの一覧'], ['外れ: kit.json の filter: ない', '進展なし: kit を 2 回直しても外れた']);
});

test('5-1 は標準出力の点検の道で分け、DB なら 6-1、7-1 と続けて 7-3 を通り、8-1 で止まる', () => {
  const c = setup({ '書き出す.mjs': [{ code: 0, stdout: 'DB\n' }], 'measure-screen.js': [{ code: 0, stdout: JSON.stringify({ result: '測った' }) }], 'run-db-test.js': [{ code: 0 }] });
  const r = run(c, '5-1');
  assert.deepEqual(ran(r), [['5-1', 0], ['6-1', 0], ['7-1', 0], ['7-3', 0]]);
  assert.equal(outOf(r)['次の step'], '8-1');
  assert.deepEqual(calls(c)[1].args, ['--tmp', c.work, '--from', 'start']);
});

test('5-1 は標準出力が「ブラウザ側」なら 5-2 で止まり、7-1 は「API」なら 7-2 で撮る', () => {
  const c = setup({ '書き出す.mjs': [{ code: 0, stdout: 'ブラウザ側\n' }, { code: 0, stdout: 'API\n' }], 'take-photos.js': [{ code: 0 }] });
  assert.equal(outOf(run(c, '5-1'))['次の step'], '5-2');
  const r = run(c, '7-1');
  assert.deepEqual(ran(r), [['7-1', 0], ['7-2', 0]]);
  assert.deepEqual(calls(c)[2].args, [path.join(c.work, 'measure.json')]);
});

test('5-4 の終了コード 4 で、書き換える既存のファイルの一覧を表示に出して 5-5 で止まり、5-6 は overwrite:=yes を付ける', () => {
  const c = setup({ '書き出す.mjs': [{ code: 4, stdout: '**書き換える既存のファイル**\n- src/a.html: 行 8\n' }, { code: 0 }], 'measure-screen.js': [{ code: 0, stdout: JSON.stringify({ result: '見出し', failure: '項目にない見出し', headings: ['操作'] }) }] });
  let r = run(c, '5-4');
  assert.equal(outOf(r)['次の step'], '5-5');
  assert.deepEqual(outOf(r)['表示'], ['**書き換える既存のファイル**', '- src/a.html: 行 8']);
  r = run(c, '5-6');
  assert.equal(calls(c)[1].args.at(-1), 'overwrite:=yes');
  assert.equal(outOf(r)['次の step'], '6-2');
  assert.deepEqual(values(c)['項目にない見出しの一覧'], ['操作']);
  assert.equal(values(c)['測るテストの失敗の 1 行目'], '項目にない見出し');
});

test('6-1 の欄 result が「作る範囲の外」なら 8-6、8-10 と続け、最終出力の見分け方の値を持って 8-11 で止まる', () => {
  const c = setup({ 'measure-screen.js': [{ code: 0, stdout: JSON.stringify({ result: '作る範囲の外' }) }], 'save-adapter.mjs': [{ code: 0 }], '書き出す.mjs': [{ code: 0, stdout: '書く先のパス=src\n部品の名前=会員\n' }] });
  const r = run(c, '6-1', '--set', 'ツールのフォルダのパス=/s/.tools');
  assert.deepEqual(ran(r), [['6-1', 0], ['8-6', 0], ['8-10', 0]]);
  assert.equal(outOf(r)['次の step'], '8-11');
  assert.deepEqual(values(c)['最終出力の見分け方の値'], ['書く先のパス=src', '部品の名前=会員']);
  assert.deepEqual(calls(c)[2].args, ['決まり/まとめ.sql/final-output-values.sql', `入力=${path.join(c.work, 'confirmed-input.json')}`, 'tools:=/s/.tools']);
});

test('6-7 の欄 result が「合わせる」なら、失敗の 1 行目を持って 6-4 で止まり、欄 result がほかの値なら中止する', () => {
  const c = setup({ 'measure-screen.js': [{ code: 0, stdout: JSON.stringify({ result: '合わせる', failure: '行が出ない' }) }, { code: 0, stdout: JSON.stringify({ result: '見出し' }) }] });
  let r = run(c, '6-7');
  assert.equal(outOf(r)['次の step'], '6-4');
  assert.equal(values(c)['測るテストの失敗の 1 行目'], '行が出ない');
  assert.deepEqual(calls(c)[0].args, ['--tmp', c.work, '--from', 'adapted']);
  r = run(c, '6-7');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.match(r.stderr, /^理由: step 6-7 の measure-screen.js が終了コード 0 で終わった/m);
});

test('8-3 の終了コード 4 で、上書きする崩れのレポートのパスを持って 8-4 で止まり、8-6 の終了コード 4 で一覧を持って 8-7 で止まる', () => {
  const c = setup({ 'write-report.js': [{ code: 4, stdout: '上書きするファイル: e2e/reports/会員.崩れのレポート.html\n' }], 'save-adapter.mjs': [{ code: 4, stdout: '**上書きするアダプタと記録と準備情報**\n- e2e/screens/会員/adapter.ts: 違う\n' }] });
  let r = run(c, '8-3');
  assert.equal(outOf(r)['次の step'], '8-4');
  assert.equal(values(c)['上書きする崩れのレポートのパス'], 'e2e/reports/会員.崩れのレポート.html');
  r = run(c, '8-6');
  assert.equal(outOf(r)['次の step'], '8-7');
  assert.equal(values(c)['上書きするアダプタと記録と準備情報の一覧'], '**上書きするアダプタと記録と準備情報**\n- e2e/screens/会員/adapter.ts: 違う');
});

test('8-9 は、アダプタの上書きの答えを --answer に渡し、ないときと形が違うときは終了コード 2 で何も実行しない', () => {
  const c = setup({ 'save-adapter.mjs': [{ code: 0 }], '書き出す.mjs': [{ code: 0, stdout: 'a=b\n' }] });
  let r = run(c, '8-9');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: アダプタの上書きの答え。渡し方: --set アダプタの上書きの答え=<値>/);
  r = run(c, '8-9', '--set', 'アダプタの上書きの答え=yes');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /overwrite、keep、unasked のどれでもない/);
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
  r = run(c, '8-9', '--set', 'アダプタの上書きの答え=keep', '--set', 'ツールのフォルダのパス=/s/.tools');
  assert.equal(outOf(r)['次の step'], '8-11', r.stderr);
  assert.deepEqual(calls(c)[0].args, ['--tmp', c.work, '--answer', 'keep']);
});

test('8-9 は、save-adapter.mjs の「警告: 」の行だけを、表示に出す', () => {
  const c = setup({ 'save-adapter.mjs': [{ code: 0, stdout: '記録した: 会員\n警告: 空の字の欄に「なし」を入れた: categories.環境.x。理由: 値がないため\n' }], '書き出す.mjs': [{ code: 0, stdout: 'a=b\n' }] });
  const r = run(c, '8-9', '--set', 'アダプタの上書きの答え=overwrite', '--set', 'ツールのフォルダのパス=/s/.tools');
  assert.equal(outOf(r)['次の step'], '8-11', r.stderr);
  assert.match(r.stdout, /警告: 空の字の欄に「なし」を入れた: categories\.環境\.x/);
  assert.doesNotMatch(r.stdout, /記録した: 会員/);
});

test('スクリプトが中止の 2 行を出して 0 でない終了コードで終わると、その 2 行を写して終了コード 1 で終わる', () => {
  const c = setup({ 'run-db-test.js': [{ code: 2, stderr: 'ほかの行\n理由: テストが失敗した。\nユーザーが次にすること: 画面を確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '7-3');
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: テストが失敗した。\nユーザーが次にすること: 画面を確かめてから、もう一度実行する。\n');
  assert.equal(outOf(r)['次の step'], '中止');
  assert.deepEqual(ran(r), [['7-3', 2]]);
});

test('スクリプトが中止の 2 行を出さないときは、step の番号とスクリプトの名前と終了コードの 2 行を出す', () => {
  const c = setup({ 'write-report.js': [{ code: 2, stderr: '読めない\n' }] });
  const r = run(c, '8-5');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: step 8-5 の write-report.js が終了コード 2 で終わった\(読めない\)。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: write-report.js の標準エラーを確かめてから、もう一度実行する。$/m);
});

test('4-1 の確定した入力が読めないときは、中止の 2 行を出して終了コード 1 で終わる', () => {
  const c = setup({ 'prepare-items-route.js': [{ code: 0 }] });
  const r = run(c, '4-1');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: step 4-1 の値かファイルを読めない\(.+\)。\nユーザーが次にすること: .+\n$/);
});

test('SKILL.md の step の番号を渡すと終了コード 2 で、何も実行しない', () => {
  const c = setup({});
  for (const n of ['2-4', '3-2', '4-8', '6-4', '8-11', '9-1', '10-1']) {
    const r = run(c, n);
    assert.equal(r.status, 2, n);
    assert.match(r.stderr, /流れ.md/);
  }
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
});

test('足りない値と、読めない値のファイルと、--set の形の誤りは、終了コード 2 で、名前と渡し方を出す', () => {
  const c = setup({ '書き出す.mjs': [{ code: 0 }] });
  let r = run(c, '8-10');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: ツールのフォルダのパス。渡し方: --set ツールのフォルダのパス=<値>/);
  r = run(c, '8-10', '--set', 'ツールのフォルダのパス');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--set のあとが「<値の名前>=<値>」の形でない/);
  fs.writeFileSync(path.join(c.work, '手順の進め方の値.json'), '{ 壊れた');
  r = run(c, '8-10');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^読めないファイル: /m);
});
