#!/usr/bin/env node
// 目的: 決まり/順に動かす.json の行 next の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、e2e のフォルダをカレントのフォルダにして続けて実行して SKILL.md の step で止まること、終了コードと標準出力の値(欄 remaining)で行き先を分けること、値を次の step に渡すこと、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/順に動かす.json の行 next、2 つ上の SKILL.md と assets/手順の進め方/流れ.md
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

// 手順の文書の「### step」の見出しから、step の番号を取り出す
const headings = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/^### step (\d+-\d+) /gm)].map((m) => m[1]);

// 偽のスクリプトは、受けた引数とカレントのフォルダを <スキル>/calls.jsonl に 1 行ずつ追加し、<スキル>/behavior.json の、スクリプトの名前の配列の n 回目の {stdout, stderr, code} を返す
const FAKE = `import fs from 'node:fs'; import path from 'node:path';
const dir = process.argv[1].slice(0, process.argv[1].lastIndexOf('/scripts/')).replace(/共通$/, 'skill'); const e2eRow = path.basename(process.argv[1]) === 'e2eを動かす.mjs'; const at = e2eRow && process.argv[2].endsWith('.json') ? 3 : 2; const name = e2eRow ? process.argv[at] + '.mjs' : path.basename(process.argv[1]) === '書き出す.mjs' ? process.argv[2] : path.basename(process.argv[1]);
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ name, args: process.argv.slice(e2eRow ? at + 1 : 2), cwd: process.cwd() }) + '\\n');
const b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8'));
const cf = path.join(dir, 'count-' + name.replaceAll('/', '-') + '.txt'); const n = fs.existsSync(cf) ? Number(fs.readFileSync(cf, 'utf8')) : 0; fs.writeFileSync(cf, String(n + 1));
const list = b[name] || []; const x = list[Math.min(n, list.length - 1)] || { code: 0 };
if (x.stdout) process.stdout.write(x.stdout); if (x.stderr) process.stderr.write(x.stderr); process.exit(x.code || 0);
`;
let count = 0;
const setup = (behavior) => {
  const root = path.join(tmp, `case-${++count}`);
  const dir = path.join(root, 'skill');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const d of Object.values(STEPS)) { const f = path.join(dir, 'scripts', d.動かす); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, FAKE); }
  fs.writeFileSync(path.join(dir, 'behavior.json'), JSON.stringify(behavior));
  const work = path.join(root, 'work'); fs.mkdirSync(work);
  const e2e = path.join(root, 'app', 'e2e'); fs.mkdirSync(e2e, { recursive: true });
  return { dir, work, root, e2e };
};
const BASE = (c) => ['--set', 'e2e のフォルダ=app/e2e', '--set', '工程=結合', '--set', '準備の検査の結果=["準備の検査 pins: 終了コード 0"]'];
const run = (c, step, ...a) => spawnSync(process.execPath, [script, 'next', c.work, step, ...BASE(c), ...a], { encoding: 'utf8', cwd: c.root, env: { ...process.env, AUTOMATING_E2E_TEST_EXECUTION_SKILL_DIR: c.dir } });
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);
const ran = (r) => outOf(r)['実行したコマンド'].map((x) => [x.step, x.終了コード]);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 6);
  // 記述の順に左右されず比べるため、両方の番号の集合を並べ替える
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of destinations(d)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
  // 関数で行き先を決める step 4-1 の行き先も、どちらかにある
  for (const to of ['5-1', '6-1']) assert.ok(STEPS[to] || inSkill.has(to), `行き先 ${to} が、どちらにもない`);
});

test('3-12 は e2e のフォルダで --prep を付けて実行し、終了コード 1 でも最後の行の JSON を実行し直しの結果にして 3-13 で止まる', () => {
  const c = setup({ 'rerun-fixed-tests.mjs': [{ code: 1, stdout: '準備の検査 4: 不合格\n{"prep":{"passed":false}}\n' }] });
  const r = run(c, '3-12');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-13');
  assert.deepEqual(calls(c)[0].args, ['結合', '--prep']);
  assert.equal(fs.realpathSync(calls(c)[0].cwd), fs.realpathSync(c.e2e));
  assert.deepEqual(values(c)['実行し直しの結果'], { prep: { passed: false } });
  assert.equal(values(c)['工程'], '結合');
});

test('3-14 は、終了コード 1 で違反の行を、0 で空の一覧を持って 3-15 で止まる', () => {
  const c = setup({ '決まり/まとめ.sql/静的な確かめ.sql': [{ code: 1, stdout: 'cases/結合/結合-TC-001.e2e.ts:3: screen.locator( を呼ぶ\n' }, { code: 0 }] });
  let r = run(c, '3-14');
  assert.equal(outOf(r)['次の step'], '3-15', r.stderr);
  assert.deepEqual(values(c)['静的な確かめの違反の一覧'], ['cases/結合/結合-TC-001.e2e.ts:3: screen.locator( を呼ぶ']);
  r = run(c, '3-14');
  assert.deepEqual(values(c)['静的な確かめの違反の一覧'], []);
});

test('4-1 は、欄 remaining が 1 件以上なら 5-1 で止まる', () => {
  const c = setup({ 'run-e2e-tests.mjs': [{ code: 1, stdout: '実行 all-1: 不合格\n{"runs":[],"notRun":[],"remaining":["TC-003"]}\n' }] });
  const r = run(c, '4-1');
  assert.equal(outOf(r)['次の step'], '5-1', r.stderr);
  assert.deepEqual(values(c)['実行の結果の要約'].remaining, ['TC-003']);
});

test('4-1 は、終了コード 1 でも remaining が空なら、6-1、6-2、7-1 と続けて 7-2 で止まり、結果の JSON のパスとテスト仕様書のパスと終わりの条件の行を持つ', () => {
  const c = setup({
    'run-e2e-tests.mjs': [{ code: 1, stdout: '{"runs":[],"notRun":[],"remaining":[]}\n' }],
    '決まり/まとめ.sql/結果の書き出し.sql': [{ code: 0, stdout: 'cases/結合/テストケース-結果-1.json\n問題なし\n' }],
    '順に動かす.mjs': [{ code: 0, stdout: 'reports/テスト仕様書-結合-1.html\n' }],
    '決まり/まとめ.sql/終わりの条件.sql': [{ code: 0, stdout: '終わりの条件 all-1 の report: 終了コード 0\n' }],
  });
  const r = run(c, '4-1');
  assert.deepEqual(ran(r), [['4-1', 1], ['6-1', 0], ['6-2', 0], ['7-1', 0]]);
  assert.equal(outOf(r)['次の step'], '7-2');
  assert.equal(values(c)['結果の JSON のパス'], 'cases/結合/テストケース-結果-1.json');
  assert.equal(values(c)['テスト仕様書のパス'], 'reports/テスト仕様書-結合-1.html');
  assert.deepEqual(calls(c).find((x) => x.name === '順に動かす.mjs').args, ['render-test-spec', '結合', 'cases/結合/テストケース-結果-1.json']);
  assert.deepEqual(values(c)['終わりの条件のコマンドの結果'], ['終わりの条件 all-1 の report: 終了コード 0']);
  // step 6-1 と 7-1 のスクリプトに渡す引数が、流れ.md のコマンドと同じことを確かめる
  assert.deepEqual(calls(c).find((x) => x.name === '決まり/まとめ.sql/結果の書き出し.sql').args, ['決まり/まとめ.sql/結果の書き出し.sql', '結果:=結合']);
  assert.deepEqual(calls(c).find((x) => x.name === '決まり/まとめ.sql/終わりの条件.sql').args, ['決まり/まとめ.sql/終わりの条件.sql', '--伏せる', 'read-masked.mjs:maskText', '--事実', 'e2e-facts.mjs', '終わり:=結合']);
});

test('6-2 は結果の JSON のパスを渡し、1 行目をテスト仕様書のパスにして 7-1 を続けて 7-2 で止まる', () => {
  const c = setup({ '順に動かす.mjs': [{ code: 0, stdout: 'reports/テスト仕様書-結合-2.html\n' }], '決まり/まとめ.sql/終わりの条件.sql': [{ code: 0, stdout: '' }] });
  const r = run(c, '6-2', '--set', '結果の JSON のパス=cases/結合/テストケース-結果-2.json');
  assert.equal(outOf(r)['次の step'], '7-2', r.stderr);
  assert.deepEqual(calls(c)[0].args, ['render-test-spec', '結合', 'cases/結合/テストケース-結果-2.json']);
  assert.equal(values(c)['テスト仕様書のパス'], 'reports/テスト仕様書-結合-2.html');
});

test('スクリプトが中止の 2 行を出して止まると、その 2 行を写して終了コード 1 で中止する', () => {
  const c = setup({ '決まり/まとめ.sql/結果の書き出し.sql': [{ code: 1, stderr: '理由: 結果入りのテストケースの JSON を書けない。\nユーザーが次にすること: 仕分けを確かめる。\n' }] });
  const r = run(c, '6-1');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.equal(r.stderr, '理由: 結果入りのテストケースの JSON を書けない。\nユーザーが次にすること: 仕分けを確かめる。\n');
});

test('2 行を出さずに止まったスクリプトは、終了コードと標準エラーの 1 行目で 2 行を作る', () => {
  const c = setup({ 'run-e2e-tests.mjs': [{ code: 2, stderr: '呼び出しの誤り: x\n' }] });
  const r = run(c, '4-1');
  assert.equal(r.status, 1);
  // 2 行を出さずに止まったスクリプトから、終了コードと 1 行目で理由の行が作られることを確かめる
  assert.match(r.stderr, /^理由: step 4-1 の e2eを動かす\.mjs run-e2e-tests が終了コード 2 で終わった\(呼び出しの誤り: x\)。\nユーザーが次にすること: /);
});

test('SKILL.md の step の番号、足りない値、一時フォルダがないときは、終了コード 2', () => {
  const c = setup({});
  let r = run(c, '3-15');
  assert.equal(r.status, 2);
  r = run(c, '6-2');
  assert.equal(r.status, 2);
  // 足りない値の名前が、結果の JSON のパスと出ることを確かめる
  assert.match(r.stderr, /^足りない値: 結果の JSON のパス。/);
  // 値のファイルを持たない新しい一時フォルダで、e2e のフォルダと工程を渡さずに呼ぶ
  const fresh = setup({});
  r = spawnSync(process.execPath, [script, 'next', fresh.work, '3-14'], { encoding: 'utf8', cwd: fresh.root, env: { ...process.env, AUTOMATING_E2E_TEST_EXECUTION_SKILL_DIR: fresh.dir } });
  assert.equal(r.status, 2);
  // 足りない値の名前が、3 つの値のどれかで出ることを確かめる
  assert.match(r.stderr, /^足りない値: (準備の検査の結果|工程|e2e のフォルダ)。/);
  // e2e のフォルダと工程だけを渡し、準備の検査の結果を渡し忘れた最初の呼び出しも、終了コード 2 で止まり、スクリプトを実行しない
  const noGates = setup({});
  r = spawnSync(process.execPath, [script, 'next', noGates.work, '3-14', '--set', 'e2e のフォルダ=app/e2e', '--set', '工程=結合'], { encoding: 'utf8', cwd: noGates.root, env: { ...process.env, AUTOMATING_E2E_TEST_EXECUTION_SKILL_DIR: noGates.dir } });
  assert.equal(r.status, 2);
  // 渡し忘れた準備の検査の結果が、足りない値として出ることを確かめる
  assert.match(r.stderr, /^足りない値: 準備の検査の結果。/);
  assert.equal(fs.existsSync(path.join(noGates.dir, 'calls.jsonl')), false);
  r = spawnSync(process.execPath, [script, 'next', path.join(tmp, 'ない'), '3-14'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  r = spawnSync(process.execPath, [script, 'next', c.work, '3-14', '--set', 'x'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
});
