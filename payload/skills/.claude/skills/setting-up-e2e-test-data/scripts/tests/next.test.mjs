#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、続けて実行して SKILL.md の step で止まること、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になること、「書く先の比べた結果」の比べ直しと「書いた」の記録の残し方、--written の付け方を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の next.mjs、1 つ上の SKILL.md と assets/手順の進め方/流れ.md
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
import { STEPS } from '../next.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'next.mjs');
const skill = path.join(here, '..', '..');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'next-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 流れの文書の「### step 番号」の見出しから、step の番号を取り出すため
const headings = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/^### step (\d+-\d+) /gm)].map((m) => m[1]);

// 偽のスクリプトは、受けた引数を <スキル>/calls.jsonl に 1 行ずつ追加し、<スキル>/behavior.json の、スクリプトの名前の配列の n 回目の {stdout, stderr, code} を返す
const FAKE = `import fs from 'node:fs';import path from 'node:path';
const dir = path.dirname(process.argv[1]).split(path.sep + 'scripts')[0].replace(/共通$/, 'skill');
const e2e = ['e2eを動かす.mjs', '順に動かす.mjs'].includes(path.basename(process.argv[1])); const at = e2e && process.argv[2].endsWith('.json') ? 3 : 2; const file = path.basename(process.argv[1]); const name = e2e ? process.argv[at] + '.mjs' : file === 'test-data.mjs' ? 'test-data ' + process.argv[2] : file;
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ name, args: process.argv.slice(e2e ? at + 1 : 2) }) + '\\n');
const b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8'));
const cf = path.join(dir, 'count-' + name.replaceAll('/', '-') + '.txt'); const n = fs.existsSync(cf) ? Number(fs.readFileSync(cf, 'utf8')) : 0; fs.writeFileSync(cf, String(n + 1));
const list = b[name] ?? []; const x = list[Math.min(n, list.length - 1)] ?? { code: 0 };
if (x.stdout) process.stdout.write(x.stdout); if (x.stderr) process.stderr.write(x.stderr); process.exit(x.code ?? 0);
`;
let count = 0;
const setup = (behavior) => {
  const root = path.join(tmp, `case-${++count}`);
  const dir = path.join(root, 'skill');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const d of Object.values(STEPS)) if (d.script) { const f = path.join(dir, 'scripts', d.script); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, FAKE); }
  fs.writeFileSync(path.join(dir, 'behavior.json'), JSON.stringify(behavior));
  const work = path.join(root, 'work'); fs.mkdirSync(work);
  const app = path.join(root, 'app'); fs.mkdirSync(path.join(app, 'e2e'), { recursive: true });
  return { dir, work, app, e2e: path.join(app, 'e2e') };
};
const run = (c, ...a) => spawnSync(process.execPath, [script, c.work, ...a], { encoding: 'utf8', env: { ...process.env, SETTING_UP_E2E_SKILL_DIR: c.dir } });
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const writeTmp = (c, name, v) => fs.writeFileSync(path.join(c.work, name), typeof v === 'string' ? v : JSON.stringify(v));
const prepInfo = { categories: { 環境: { shape: { shape: { value: '実行のたびに立てて止める' } }, facts: [{ name: '使う node のパスと版', value: '/opt/node22/bin/node v22.22.3' }] }, データ: { db: { kind: { value: 'sqlite' } } } } };

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 29);
  // 流れの文書と定義の step の集まりを、順の違いを除いて比べるために並べ替える
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('続けて実行して SKILL.md の step で止まり、次の step と終了コード 0 を出し、ブラウザの置き場を後ろの step に渡す', () => {
  const c = setup({
    'run-e2e-doctor.mjs': [{ code: 0, stdout: JSON.stringify({ 'ブラウザの入れ方': '環境の置き場を使う: /opt/browsers', 'doctor の終了コード': 0 }) }],
    'run-login-setup.mjs': [{ code: 0, stdout: JSON.stringify({ 'setup の終了コード': 0, '実行の方法の確認の結果': null }) }],
  });
  const r = run(c, '7-16', '--set', `アプリのリポジトリのパス=${c.app}`, '--set', '工程=結合');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['次の step'], '7-20');
  assert.deepEqual(out['実行したコマンド'].map((x) => [x.step, x.終了コード]), [['7-16', 0], ['7-18', 0], ['7-19', 0]]);
  assert.equal(out['値']['ブラウザの入れ方'], '環境の置き場を使う: /opt/browsers');
  assert.equal(out['値']['setup の終了コード'], 0);
  assert.deepEqual(calls(c)[1].args, [c.e2e, '--browsers-path', '/opt/browsers']);
  assert.deepEqual(calls(c)[2].args, [c.e2e, '--stage', '結合', '--browsers-path', '/opt/browsers']);
  assert.equal(values(c)['doctor の終了コード'], 0);
});

test('調べた結果.json から工程と元の JSON の絶対パスを決め、9-1 に渡す', () => {
  const c = setup({ 'run-prep-checks.mjs': [{ code: 5, stdout: JSON.stringify({ allPassed: false }) }] });
  writeTmp(c, '調べた結果.json', { 工程: '結合', '元の JSON の絶対パス': '/docs/結合.json' });
  const r = run(c, '9-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '9-2');
  assert.deepEqual(calls(c)[0].args, [c.e2e, '結合', '/docs/結合.json']);
});

test('2-4 は、調べた結果.json がなくても、アプリのリポジトリのパスだけで仕組みを確かめ、2-5 で止まる。足りないときは中止の 2 行を写す', () => {
  const c = setup({ '確かめる.mjs': [{ code: 0 }, { code: 1, stdout: JSON.stringify({ 知らせ: ['理由: e2e/info/準備情報.json がない。', 'ユーザーが次にすること: setting-up-e2e-test-harness で、E2E テストを実行する仕組みを作ってから、もう一度依頼する。'] }) }] });
  let r = run(c, '2-4', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '2-5');
  assert.deepEqual(calls(c)[0].args, [path.join(c.dir, 'references', 'まとめ.sql/仕組みがある.sql'), `リポジトリ:=${c.app}`]);
  assert.equal(values(c)['アプリのリポジトリのパス'], c.app);
  r = run(c, '2-4');
  assert.equal(r.status, 1);
  // 次にすることの行が、仕組みを作るスキルを案内することを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: setting-up-e2e-test-harness で/m);
});

test('2-4 は、足りない物が e2e/node_modules だけ(終了コード 127)のときは、中止せずに、入れてよいかを聞く 2-8 で止まる', () => {
  const c = setup({ '確かめる.mjs': [{ code: 127, stdout: JSON.stringify({ 知らせ: ['理由: e2e/node_modules がない。'] }) }] });
  const r = run(c, '2-4', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '2-8');
});

test('スクリプトが中止の 2 行を出して 0 でない終了コードで終わると、その 2 行を写して終了コード 1 で終わる', () => {
  const c = setup({ 'check-prep-passwords.mjs': [{ code: 6, stderr: 'ほかの行\n理由: users.env の利用者のパスワードが含まれる。\nユーザーが次にすること: 直してから、もう一度依頼する。\n' }] });
  const r = run(c, '7-14', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: users.env の利用者のパスワードが含まれる。\nユーザーが次にすること: 直してから、もう一度依頼する。\n');
  assert.equal(JSON.parse(r.stdout)['次の step'], '中止');
});

test('step 8-4 は、read-masked.mjs が標準エラーに出した中止の 2 行を写して終了コード 1 で終わる', () => {
  const c = setup({ 'read-masked.mjs': [{ code: 2, stderr: '読めない: trace.md(ENOENT)。\n理由: 読むファイルを、パスワードの字を伏せて読めない(上の「読めない:」の行)。\nユーザーが次にすること: 上の行が指すファイルのパスと読み取りの権限を確かめてから、もう一度実行する。\n' }] });
  const r = run(c, '8-4', '--set', `アプリのリポジトリのパス=${c.app}`, '--set', 'いま処理している落ちた試しの trace.md のパス=/none/trace.md');
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: 読むファイルを、パスワードの字を伏せて読めない(上の「読めない:」の行)。\nユーザーが次にすること: 上の行が指すファイルのパスと読み取りの権限を確かめてから、もう一度実行する。\n');
  assert.equal(JSON.parse(r.stdout)['次の step'], '中止');
});

test('スクリプトが中止の 2 行を出さないときは、step の番号とスクリプトの名前と終了コードの 2 行を出す', () => {
  const c = setup({ 'route-preparation-env.mjs': [{ code: 2, stderr: '読めない\n' }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '5-13', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 1);
  // 理由の行が、落ちた step とスクリプトと終了コードを出すことを確かめるため
  assert.match(r.stderr, /^理由: step 5-13 の e2eを動かす\.mjs route-preparation-env が終了コード 2 で終わった\(読めない\)。$/m);
  // 次にすることの行が、落ちたスクリプトの標準エラーを案内することを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: e2eを動かす\.mjs route-preparation-env の標準エラーを確かめてから、もう一度実行する。$/m);
});

test('SKILL.md の step の番号を渡すと終了コード 2 で、何も実行しない', () => {
  const c = setup({});
  for (const n of ['5-1', '2-5', '9-4']) {
    const r = run(c, n, '--set', `アプリのリポジトリのパス=${c.app}`);
    assert.equal(r.status, 2, n);
    // エラーが、読めない流れ.md の名前を出すことを確かめるため
    assert.match(r.stderr, /流れ.md/);
  }
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
});

test('足りない値は、終了コード 2 で、値の名前と --set の渡し方を出す', () => {
  const c = setup({});
  let r = run(c, '7-16');
  assert.equal(r.status, 2);
  // 足りない値の名前と渡し方が出ることを確かめるため
  assert.match(r.stderr, /足りない値: アプリのリポジトリのパス。渡し方: --set アプリのリポジトリのパス=<値>/);
  r = run(c, '3-3', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 2);
  // 工程を渡す引数の案内が出ることを確かめるため
  assert.match(r.stderr, /--set 工程=/);
  r = run(c, '8-4', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 2);
  // trace.md のパスを渡す引数の案内が出ることを確かめるため
  assert.match(r.stderr, /--set いま処理している落ちた試しの trace.md のパス=/);
});

test('書く先の比べた結果は、最後に比べた結果を使い、この実行で書いた の印を残し、--written は印を持つパスにだけ付く', () => {
  // 偽の出力は、e2e のフォルダのパスが決まってから書く
  const c = setup({});
  const info = path.join(c.e2e, 'info', '準備情報.json');
  const html = path.join(c.e2e, 'reports', '準備情報.html');
  fs.writeFileSync(path.join(c.dir, 'behavior.json'), JSON.stringify({
    // --write、--redraft、--write の順に呼ぶ
    'build-preparation-info.mjs': [
      { code: 0, stdout: JSON.stringify({ results: [{ path: info, state: 'この実行で書いた' }, { path: html, state: '同じ' }] }) },
      { code: 0, stdout: JSON.stringify({ compared: { 'info/準備情報.json': '違う', 'reports/準備情報.html': '同じ' }, written: [], warnings: ['w1'] }) },
      { code: 0, stdout: JSON.stringify({ results: [{ path: info, state: '同じ' }, { path: html, state: '同じ' }] }) },
    ],
    '書き出す.mjs': [{ code: 4, stdout: '上書き: lib/users.mjs\n' }],
  }));
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '準備のファイルの決定.json', {});
  writeTmp(c, '調べた結果.json', { 工程: '結合', '元の JSON の絶対パス': '/docs/結合.json' });
  const base = ['--set', `アプリのリポジトリのパス=${c.app}`];
  let r = run(c, '5-18', ...base);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '6-1');
  assert.deepEqual(calls(c)[0].args.filter((a) => a === '--written'), [], '初めは印がない');
  r = run(c, '7-7', ...base);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '7-10');
  let v = values(c)['書く先の比べた結果'];
  assert.deepEqual(v['info/準備情報.json'], { 結果: '違う', この実行で書いた: true });
  assert.deepEqual(v['reports/準備情報.html'], { 結果: '同じ', この実行で書いた: false });
  assert.deepEqual(values(c)['手順書で進められなかった点'], ['w1']);
  r = run(c, '5-18', ...base);
  assert.equal(r.status, 0, r.stderr);
  const args = calls(c).filter((x) => x.name === 'build-preparation-info.mjs' && x.args[0] === '--write')[1].args;
  assert.deepEqual(args.slice(0, 3), ['--write', '--written', info]);
  assert.equal(args.filter((a) => a === '--written').length, 1);
  v = values(c)['書く先の比べた結果'];
  assert.deepEqual(v['info/準備情報.json'], { 結果: '同じ', この実行で書いた: true }, '「同じ」で比べ直しても印は残る');
});

test('8-7 は印を持つ try-files のパスにだけ --written を付け、8-14 は突き合わせに印があるときだけ --written を付ける', () => {
  const c = setup({
    'test-data finish-try': [{ code: 0, stdout: JSON.stringify({ 比べた結果: [{ パス: 'work/.e2e/try-files/試し-TC-002.e2e.ts', 結果: 'ない' }], 書いた: ['work/.e2e/try-files/試し-TC-002.e2e.ts'], 消した: [] }) }],
    'test-data matching': [{ code: 0, stdout: JSON.stringify({ パス: 'cases/結合/突き合わせ.json', 比べた結果: '違う', 書いた: true, 中身: '{}\n' }) }],
  });
  writeTmp(c, '調べた結果.json', { 工程: '結合', '元の JSON の絶対パス': '/docs/結合.json' });
  writeTmp(c, '突き合わせの決定.json', {});
  const before = {
    'work/.e2e/try-files/試し-TC-001.e2e.ts': { 結果: 'ない', この実行で書いた: true },
    'work/.e2e/try-files/試し-TC-009.e2e.ts': { 結果: '同じ', この実行で書いた: false },
    'cases/結合/突き合わせ.json': { 結果: 'ない', この実行で書いた: true },
  };
  let r = run(c, '8-7', '--set', `アプリのリポジトリのパス=${c.app}`, '--set', `書く先の比べた結果=${JSON.stringify(before)}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '8-10');
  assert.deepEqual(calls(c)[0].args, ['finish-try', c.e2e, '結合', '--written', 'work/.e2e/try-files/試し-TC-001.e2e.ts']);
  assert.equal(values(c)['書く先の比べた結果']['work/.e2e/try-files/試し-TC-002.e2e.ts'].この実行で書いた, true);
  r = run(c, '8-14');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(calls(c)[1].args, ['matching', c.e2e, '結合', path.join(c.work, '突き合わせの決定.json'), '/docs/結合.json', '--written']);
  assert.equal(values(c)['突き合わせの中身'], '{}\n');
  assert.deepEqual(values(c)['書く先の比べた結果']['cases/結合/突き合わせ.json'], { 結果: '違う', この実行で書いた: true });
});

test('上書きを聞く step で止まるときは、上書きするパスを表示に出す', () => {
  const c = setup({ 'write-prep-templates.mjs': [{ code: 4, stdout: '上書き: cases/結合/準備の確かめ.e2e.ts\n' }] });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '調べた結果.json', { 工程: '結合', '元の JSON の絶対パス': '/docs/結合.json' });
  const r = run(c, '7-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['次の step'], '7-2');
  assert.deepEqual(out['表示'], ['上書き: cases/結合/準備の確かめ.e2e.ts']);
  assert.deepEqual(calls(c)[0].args.slice(0, 3), [c.e2e, '実行のたびに立てて止める', '結合']);
  assert.equal(values(c)['書く先の比べた結果']['cases/結合/準備の確かめ.e2e.ts'].結果, '違う');
});

test('7-1 の比べた結果の「(プロジェクトが持つ。書かない)」の添え書きは、そのまま残す(step 7-20 が行き先を分けるため)', () => {
  const c = setup({ 'write-prep-templates.mjs': [{ code: 0, stdout: JSON.stringify({ compared: { 'lib/users.mjs': '同じ(プロジェクトが持つ。書かない)', 'lib/run-e2e.mjs': '違う' }, written: ['lib/run-e2e.mjs'], parts: [], templateNewer: [] }) }] });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '調べた結果.json', { 工程: '結合', '元の JSON の絶対パス': '/docs/結合.json' });
  const r = run(c, '7-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(values(c)['書く先の比べた結果']['lib/users.mjs'].結果, '同じ(プロジェクトが持つ。書かない)');
  assert.equal(values(c)['書く先の比べた結果']['lib/run-e2e.mjs'].結果, '違う');
});

test('7-7 が形に合わない(終了コード 1)ときは、欄ごとの行を「準備の確かめの違反」にして 7-8 で止まる', () => {
  const c = setup({ 'build-preparation-info.mjs': [{ code: 1, stdout: '$.categories.環境: 形が違う\n$.meta: 欄がない\n' }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '7-7', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '7-8');
  assert.deepEqual(values(c)['準備の確かめの違反'], ['$.categories.環境: 形が違う', '$.meta: 欄がない']);
});

test('中止したときは、スクリプトの出力から値を読まず、書いた印も付けない', () => {
  const c = setup({ 'test-data place': [{ code: 2, stderr: '理由: 書けない。\nユーザーが次にすること: 確かめる。\n' }] });
  writeTmp(c, '調べた結果.json', { 工程: '結合', '元の JSON の絶対パス': '/docs/結合.json' });
  const r = run(c, '4-4', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 1);
  assert.equal(values(c)['書く先の比べた結果'], undefined);
});

test('一時フォルダの JSON を読めないときは、中止の 2 行を出して終了コード 1 で終わる', () => {
  const c = setup({});
  writeTmp(c, '調べた結果.json', '{ 壊れた');
  const r = run(c, '9-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 1);
  // 値かファイルを読めないという理由の行を確かめるため
  assert.match(r.stderr, /^理由: step 9-1 の値かファイルを読めない/m);
  // ユーザーが次にすることの行が出ることを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: /m);
  assert.equal(JSON.parse(r.stdout)['次の step'], '中止');
});

test('9-5 は一時フォルダを消し、値のファイルを書かずに 10-1 で止まる', () => {
  const c = setup({});
  const r = run(c, '9-5');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '10-1');
  assert.equal(fs.existsSync(c.work), false);
});

test('--set 書く先の比べた結果に加える は、置き換えずにパスごとに追加し、印を残す', () => {
  const c = setup({ 'write-prep-templates.mjs': [{ code: 0, stdout: JSON.stringify({ compared: {}, written: [], parts: [], templateNewer: [] }) }] });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '調べた結果.json', { 工程: '結合', '元の JSON の絶対パス': '/docs/結合.json' });
  writeTmp(c, '手順の進め方の値.json', { 書く先の比べた結果: { 'cases/結合/記録.json': { 結果: '違う', この実行で書いた: true } } });
  const r = run(c, '7-1', '--set', `アプリのリポジトリのパス=${c.app}`, '--set', '書く先の比べた結果に加える={"info/準備情報.json":"この実行で書いた","package.json":"同じ"}');
  assert.equal(r.status, 0, r.stderr);
  const v = values(c)['書く先の比べた結果'];
  assert.equal(v['cases/結合/記録.json'].この実行で書いた, true);
  assert.equal(v['info/準備情報.json'].この実行で書いた, true);
  assert.equal(v['package.json'].結果, '同じ');
  assert.equal(values(c)['書く先の比べた結果に加える'], undefined);
});


test('8-9 は、工程が決まらない試しのファイルの案内を表示に出す', () => {
  const c = setup({ 'test-data finish-try': [{ code: 0, stdout: JSON.stringify({ 比べた結果: [], 書いた: [], 工程が決まらない試しのファイル: ['work/.e2e/try-files/試し-TC-009.e2e.ts'] }) }] });
  const r = run(c, '8-9', '--set', `アプリのリポジトリのパス=${c.app}`, '--set', '工程=結合');
  assert.equal(r.status, 0, r.stderr);
  // 表示に、工程が決まらない試しのファイルの案内が出ることを確かめるため
  assert.match(JSON.parse(r.stdout)['表示'].join('\n'), /^案内: work\/\.e2e\/try-files\/試し-TC-009\.e2e\.ts: 試しのファイルの工程が決まらない/);
});
