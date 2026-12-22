#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、続けて実行して SKILL.md の step で止まること、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になること、「書く先の比べた結果」の比べ直しと印の残し方、--written の付け方を確かめる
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
const FAKE = `import fs from 'node:fs';import path from 'node:path';
const dir = path.dirname(path.dirname(process.argv[1])); const name = path.basename(process.argv[1]);
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ name, args: process.argv.slice(2) }) + '\\n');
const b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8'));
const cf = path.join(dir, 'count-' + name + '.txt'); const n = fs.existsSync(cf) ? Number(fs.readFileSync(cf, 'utf8')) : 0; fs.writeFileSync(cf, String(n + 1));
const list = b[name] ?? []; const x = list[Math.min(n, list.length - 1)] ?? { code: 0 };
if (x.stdout) process.stdout.write(x.stdout); if (x.stderr) process.stderr.write(x.stderr); process.exit(x.code ?? 0);
`;
let count = 0;
const setup = (behavior) => {
  const root = path.join(tmp, `case-${++count}`);
  const dir = path.join(root, 'skill');
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const d of Object.values(STEPS)) if (d.script) fs.writeFileSync(path.join(dir, 'scripts', d.script), FAKE);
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
  assert.equal(flow.length, 22);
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
  const r = run(c, '5-19', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['次の step'], '5-24');
  assert.deepEqual(out['実行したコマンド'].map((x) => [x.step, x.終了コード]), [['5-19', 0], ['5-23', 0]]);
  assert.equal(out['値']['ブラウザの入れ方'], '環境の置き場を使う: /opt/browsers');
  assert.equal(out['値']['setup の終了コード'], 0);
  assert.deepEqual(calls(c)[1].args, [c.e2e, '--browsers-path', '/opt/browsers']);
  assert.equal(values(c)['doctor の終了コード'], 0);
});

test('アプリのリポジトリと e2e のパスだけの引数で、3-3 と 4-7 と 5-27 と 5-34 と 6-1 を実行する', () => {
  const c = setup({
    'prepare-e2e-workspace.mjs': [{ code: 0, stdout: JSON.stringify({ 書く先の比べた結果: [{ パス: path.join('x', 'e2e', 'info', '記録.json'), 結果: 'ない', この実行で書いた: true }] }) }],
    'check-preparation-users-and-env.mjs': [{ code: 3, stdout: JSON.stringify({ users: { users: ['CLERK'] }, running: null }) }],
    'run-prep-check-and-mask-reports.mjs': [{ code: 0, stdout: JSON.stringify({ 'prep:check の終了コード': 0 }) + '\n伏せて読んだ setup と prep:check の報告:\nx\n' }],
    'write-checked-preparation-info.mjs': [{ code: 0, stdout: JSON.stringify({ 警告: [], 書く先の比べた結果: [], 準備情報の形の違反: [], 準備の確かめの違反: [] }) }],
    'run-prep-checks.mjs': [{ code: 3, stdout: JSON.stringify({ allPassed: false }) }],
  });
  writeTmp(c, '準備情報.json', prepInfo);
  const base = ['--set', `アプリのリポジトリのパス=${c.app}`];
  let r = run(c, '3-3', ...base, '--set', 'phase 2 を始めた時刻=10:00', '--set', 'phase 2 を終えた時刻=10:05');
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-1', r.stderr);
  assert.deepEqual(calls(c)[0].args, ['--write', c.app, 'phase 2 入力の確定=10:00=10:05']);
  r = run(c, '4-7', ...base);
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-10', r.stderr);
  assert.deepEqual(calls(c)[1].args, [c.e2e, path.join(c.work, '準備情報.json')]);
  assert.deepEqual(values(c)['利用者の確かめの結果'], { users: ['CLERK'] });
  r = run(c, '5-27', ...base);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-28', r.stderr);
  assert.deepEqual(calls(c)[2].args, [c.e2e, '--copy-counts']);
  writeTmp(c, '準備情報.json', prepInfo);
  r = run(c, '5-34', ...base);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(calls(c)[3].args, [path.join(c.work, '準備情報.json'), c.e2e]);
  assert.deepEqual(calls(c)[4].args, [c.e2e]);
  assert.equal(JSON.parse(r.stdout)['次の step'], '6-2');
});

test('スクリプトが中止の 2 行を出して 0 でない終了コードで終わると、その 2 行を写して終了コード 1 で終わる', () => {
  const c = setup({ 'check-prep-passwords.mjs': [{ code: 4, stderr: 'ほかの行\n理由: users.env の利用者のパスワードが含まれる。\nユーザーが次にすること: 直してから、もう一度依頼する。\n' }] });
  const r = run(c, '5-17', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: users.env の利用者のパスワードが含まれる。\nユーザーが次にすること: 直してから、もう一度依頼する。\n');
  assert.equal(JSON.parse(r.stdout)['次の step'], '中止');
  assert.equal(values(c)['書く先の比べた結果'], undefined, '中止したときは、出力から値を読まない');
});

test('スクリプトが中止の 2 行を出さないときは、step の番号とスクリプトの名前と終了コードの 2 行を出す', () => {
  const c = setup({ 'route-preparation-env.mjs': [{ code: 2, stderr: '読めない\n' }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '4-15', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: step 4-15 の route-preparation-env.mjs が終了コード 2 で終わった\(読めない\)。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: route-preparation-env.mjs の標準エラーを確かめてから、もう一度実行する。$/m);
});

test('SKILL.md の step の番号を渡すと終了コード 2 で、何も実行しない', () => {
  const c = setup({});
  for (const n of ['4-1', '2-4', '6-4']) {
    const r = run(c, n, '--set', `アプリのリポジトリのパス=${c.app}`);
    assert.equal(r.status, 2, n);
    assert.match(r.stderr, /流れ.md/);
  }
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
});

test('足りない値は、終了コード 2 で、値の名前と --set の渡し方を出す', () => {
  const c = setup({});
  let r = run(c, '5-19');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: アプリのリポジトリのパス。渡し方: --set アプリのリポジトリのパス=<値>/);
  r = run(c, '3-3', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--set phase 2 を始めた時刻=/);
  r = run(c, '4-15', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りないファイル: .*準備情報\.json。渡し方: step 4-1 で/);
});

test('書く先の比べた結果は、最後に比べた結果を使い、この実行で書いた の印を残し、--written は印を持つパスにだけ付く', () => {
  // 偽の出力は、e2e のフォルダのパスが決まってから書く
  const c = setup({});
  const info = path.join(c.e2e, 'info', '準備情報.json');
  const html = path.join(c.e2e, 'reports', '準備情報.html');
  fs.writeFileSync(path.join(c.dir, 'behavior.json'), JSON.stringify({
    'write-preparation-info.mjs': [
      { code: 0, stdout: JSON.stringify({ results: [{ path: info, state: 'この実行で書いた' }, { path: html, state: '同じ' }] }) },
      { code: 0, stdout: JSON.stringify({ results: [{ path: info, state: '同じ' }, { path: html, state: '同じ' }] }) },
    ],
    'write-prep-templates.mjs': [{ code: 3, stdout: '上書き: lib/run-e2e.mjs\n' }],
    'write-prep-info-redraft.mjs': [{ code: 0, stdout: JSON.stringify({ compared: { 'info/準備情報.json': '違う', 'reports/準備情報.html': '同じ' }, written: [], warnings: ['w1'] }) }],
    'write-prep-decision-files.mjs': [{ code: 3, stdout: '上書き: lib/users.mjs\n' }],
  }));
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '準備のファイルの決定.json', {});
  const base = ['--set', `アプリのリポジトリのパス=${c.app}`];
  let r = run(c, '4-25', ...base);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-2');
  assert.deepEqual(calls(c)[0].args.filter((a) => a === '--written'), [], '初めは印がない');
  assert.deepEqual(calls(c)[0].args, [path.join(c.work, '準備情報.json'), c.e2e]);
  r = run(c, '5-10', ...base);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-13');
  let v = values(c)['書く先の比べた結果'];
  assert.deepEqual(v['info/準備情報.json'], { 結果: '違う', この実行で書いた: true });
  assert.deepEqual(v['reports/準備情報.html'], { 結果: '同じ', この実行で書いた: false });
  assert.deepEqual(values(c)['手順書で進められなかった点'], ['w1']);
  r = run(c, '4-25', ...base);
  assert.equal(r.status, 0, r.stderr);
  const args = calls(c).filter((x) => x.name === 'write-preparation-info.mjs')[1].args;
  assert.deepEqual(args.slice(0, 2), ['--written', info]);
  assert.equal(args.filter((a) => a === '--written').length, 1);
  v = values(c)['書く先の比べた結果'];
  assert.deepEqual(v['info/準備情報.json'], { 結果: '同じ', この実行で書いた: true }, '「同じ」で比べ直しても印は残る');
});

test('上書きを聞く step で止まるときは、上書きするパスを表示に出し、5-1 には工程を渡さない', () => {
  const c = setup({ 'write-prep-templates.mjs': [{ code: 3, stdout: '上書き: lib/run-e2e.mjs\n' }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '5-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['次の step'], '5-2');
  assert.deepEqual(out['表示'], ['上書き: lib/run-e2e.mjs']);
  assert.deepEqual(calls(c)[0].args, [c.e2e, '実行のたびに立てて止める', path.join(c.work, 'この実行で書いたファイル.json')]);
  assert.equal(values(c)['書く先の比べた結果']['lib/run-e2e.mjs'].結果, '違う');
});

test('5-1 の比べた結果の「(プロジェクトが持つ。書かない)」の添え書きは、そのまま残す(step 5-28 が行き先を分けるため)', () => {
  const c = setup({ 'write-prep-templates.mjs': [{ code: 0, stdout: JSON.stringify({ compared: { 'lib/users.mjs': '同じ(プロジェクトが持つ。書かない)', 'lib/run-e2e.mjs': '違う' }, written: ['lib/run-e2e.mjs'], parts: [], templateNewer: [] }) }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '5-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(values(c)['書く先の比べた結果']['lib/users.mjs'].結果, '同じ(プロジェクトが持つ。書かない)');
  assert.equal(values(c)['書く先の比べた結果']['lib/run-e2e.mjs'].結果, '違う');
});

test('5-6 は、環境.facts の行「使う node のパスと版」の node のフォルダを渡す', () => {
  const c = setup({ 'install-e2e-and-deps.mjs': [{ code: 0 }] });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '依存と e2e の入れ方.json', {});
  const r = run(c, '5-6', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-7');
  assert.equal(calls(c)[0].args[2], '/opt/node22/bin');
});

test('5-10 が形に合わない(終了コード 1)ときは、欄ごとの行を「準備の確かめの違反」にして 5-11 で止まる', () => {
  const c = setup({ 'write-prep-info-redraft.mjs': [{ code: 1, stdout: '$.categories.環境: 形が違う\n$.meta: 欄がない\n' }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '5-10', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-11');
  assert.deepEqual(values(c)['準備の確かめの違反'], ['$.categories.環境: 形が違う', '$.meta: 欄がない']);
});

test('一時フォルダの JSON を読めないときは、読めないファイルと渡し方を出して終了コード 2 で終わる', () => {
  const c = setup({});
  writeTmp(c, '準備情報.json', '{ 壊れた');
  const r = run(c, '5-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^読めないファイル: /m);
  writeTmp(c, '手順の進め方の値.json', '{ 壊れた');
  const b = run(c, '5-1');
  assert.equal(b.status, 2);
  assert.match(b.stderr, /^読めないファイル: /m);
});

test('6-5 は一時フォルダを消し、値のファイルを書かずに 7-1 で止まる', () => {
  const c = setup({});
  const r = run(c, '6-5');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '7-1');
  assert.equal(fs.existsSync(c.work), false);
});

test('--set 書く先の比べた結果に加える は、置き換えずにパスごとに追加し、印を残す', () => {
  const c = setup({ 'write-prep-templates.mjs': [{ code: 0, stdout: JSON.stringify({ compared: {}, written: [], parts: [], templateNewer: [] }) }] });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '手順の進め方の値.json', { 書く先の比べた結果: { 'info/記録.json': { 結果: '違う', この実行で書いた: true } } });
  const r = run(c, '5-1', '--set', `アプリのリポジトリのパス=${c.app}`, '--set', '書く先の比べた結果に加える={"info/準備情報.json":"この実行で書いた","package.json":"同じ"}');
  assert.equal(r.status, 0, r.stderr);
  const v = values(c)['書く先の比べた結果'];
  assert.equal(v['info/記録.json'].この実行で書いた, true);
  assert.equal(v['info/準備情報.json'].この実行で書いた, true);
  assert.equal(v['package.json'].結果, '同じ');
  assert.equal(values(c)['書く先の比べた結果に加える'], undefined);
});
