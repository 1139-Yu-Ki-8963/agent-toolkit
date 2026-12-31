#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、続けて実行して SKILL.md の step で止まること、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になること、「書く先の比べた結果」の比べ直しと印の残し方、--written の付け方を確かめる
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
import { STEPS } from '../next.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'next.mjs');
const skill = path.join(here, '..', '..');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'next-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 手順のファイルの見出しから、step の番号を順に取り出すため
const headings = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/^### step (\d+-\d+) /gm)].map((m) => m[1]);

// 偽のスクリプトは、受けた引数を <スキル>/calls.jsonl に 1 行ずつ追加し、<スキル>/behavior.json の、スクリプトの名前の配列の n 回目の {stdout, stderr, code} を返す
const FAKE = `import fs from 'node:fs';import path from 'node:path';
const shared = path.basename(path.dirname(process.argv[1])) === 'shared';
const dir = path.resolve(process.argv[1], shared ? '../../..' : '../..').replace(/共通$/, 'skill'); const at = shared && process.argv[2].endsWith('.json') ? 3 : 2; const file = path.basename(process.argv[1]); const name = shared ? process.argv[at] + '.mjs' : file === 'test-env.mjs' ? 'test-env ' + process.argv[2] : file;
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ name, args: process.argv.slice(shared ? at + 1 : 2) }) + '\\n');
const b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8'));
const cf = path.join(dir, 'count-' + name.replaceAll('/', '-') + '.txt'); const n = fs.existsSync(cf) ? Number(fs.readFileSync(cf, 'utf8')) : 0; fs.writeFileSync(cf, String(n + 1));
const list = b[name] ?? []; const x = list[Math.min(n, list.length - 1)] ?? { code: 0 };
if (x.stdout) process.stdout.write(x.stdout); if (x.stderr) process.stderr.write(x.stderr); process.exit(x.code ?? 0);
`;
let count = 0;
const setup = (behavior) => {
  const root = path.join(tmp, `case-${++count}`);
  const dir = path.join(root, 'skill');
  fs.mkdirSync(path.join(dir, 'scripts', 'shared'), { recursive: true });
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
  assert.equal(flow.length, 28);
  // 流れの step と STEPS の step が同じ集まりかを、順によらず確かめるため並べて比べる
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('続けて実行して SKILL.md の step で止まり、次の step と終了コード 0 を出し、ブラウザの置き場を後ろの step に渡す', { skip: AJV_SKIP }, () => {
  const c = setup({
    'run-e2e-doctor.mjs': [{ code: 0, stdout: JSON.stringify({ 'ブラウザの入れ方': '環境の置き場を使う: /opt/browsers', 'doctor の終了コード': 0 }) }],
    'run-login-setup.mjs': [{ code: 0, stdout: JSON.stringify({ 'setup の終了コード': 0, '実行の方法の確認の結果': null }) }],
  });
  const r = run(c, '5-18', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['次の step'], '5-24');
  assert.deepEqual(out['実行したコマンド'].map((x) => [x.step, x.終了コード]), [['5-18', 0], ['5-23', 0]]);
  assert.equal(out['値']['ブラウザの入れ方'], '環境の置き場を使う: /opt/browsers');
  assert.equal(out['値']['setup の終了コード'], 0);
  assert.deepEqual(calls(c)[1].args, [c.e2e, '--browsers-path', '/opt/browsers']);
  assert.equal(values(c)['doctor の終了コード'], 0);
});

test('アプリのリポジトリと e2e のパスだけの引数で、3-3 と 4-7 と 5-27 と 5-34 と 6-1 を実行する', { skip: AJV_SKIP }, () => {
  const c = setup({
    'prepare-e2e-workspace.mjs': [{ code: 0, stdout: JSON.stringify({ 書く先の比べた結果: [{ パス: path.join('x', 'e2e', 'info', '記録.json'), 結果: 'ない', この実行で書いた: true }] }) }],
    '決まり/check-users-env.sql.mjs': [{ code: 5, stdout: JSON.stringify({ users: { users: ['CLERK'] }, running: null }) }],
    'run-prep-check-and-mask-reports.mjs': [{ code: 0, stdout: JSON.stringify({ 'prep:check の終了コード': 0 }) + '\n伏せて読んだ setup と prep:check の報告:\nx\n' }],
    'build-preparation-info.mjs': [{ code: 0, stdout: JSON.stringify({ 警告: [], 書く先の比べた結果: [], 準備情報の形の違反: [], 準備の確かめの違反: [] }) }],
    'run-prep-checks.mjs': [{ code: 5, stdout: JSON.stringify({ allPassed: false }) }],
  });
  writeTmp(c, '準備情報.json', prepInfo);
  const base = ['--set', `アプリのリポジトリのパス=${c.app}`];
  let r = run(c, '3-3', ...base, '--set', 'phase 2 を始めた時刻=10:00', '--set', 'phase 2 を終えた時刻=10:05');
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-1', r.stderr);
  assert.deepEqual(calls(c)[0].args, ['--write', c.app, 'phase 2 入力の確定=10:00=10:05']);
  r = run(c, '4-7', ...base);
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-10', r.stderr);
  assert.deepEqual(calls(c)[1].args, ['--事実', '../../共通/scripts/環境の応答.mjs', '見る:=すべて', `e2e:=${c.e2e}`, `下書き=${path.join(c.work, '準備情報.json')}`]);
  assert.deepEqual(values(c)['利用者の確かめの結果'], { users: ['CLERK'] });
  r = run(c, '5-27', ...base);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-28', r.stderr);
  assert.deepEqual(calls(c)[2].args, [c.e2e, '--copy-counts']);
  writeTmp(c, '準備情報.json', prepInfo);
  r = run(c, '5-34', ...base);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(calls(c)[3].args, ['--checked', path.join(c.work, '準備情報.json'), c.e2e]);
  assert.deepEqual(calls(c)[4].args, [c.e2e]);
  assert.equal(JSON.parse(r.stdout)['次の step'], '6-2');
});

test('スクリプトが中止の 2 行を出して 0 でない終了コードで終わると、その 2 行を写して終了コード 1 で終わる', { skip: AJV_SKIP }, () => {
  const c = setup({ 'check-prep-passwords.mjs': [{ code: 6, stderr: 'ほかの行\n理由: users.env の利用者のパスワードが含まれる。\nユーザーが次にすること: 直してから、もう一度依頼する。\n' }] });
  const r = run(c, '5-16', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: users.env の利用者のパスワードが含まれる。\nユーザーが次にすること: 直してから、もう一度依頼する。\n');
  assert.equal(JSON.parse(r.stdout)['次の step'], '中止');
  assert.equal(values(c)['書く先の比べた結果'], undefined, '中止したときは、出力から値を読まない');
});

test('スクリプトが中止の 2 行を出さないときは、step の番号とスクリプトの名前と終了コードの 2 行を出す', { skip: AJV_SKIP }, () => {
  const c = setup({ 'route-preparation-env.mjs': [{ code: 2, stderr: '読めない\n' }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '4-15', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 1);
  // 失敗した step とスクリプトと終了コードが、理由に出ることを確かめるため
  assert.match(r.stderr, /^理由: step 4-15 の e2eを動かす\.mjs route-preparation-env が終了コード 2 で終わった\(読めない\)。$/m);
  // 次にすることが、失敗したスクリプトの標準エラーを指すことを確かめるため
  assert.match(r.stderr, /^ユーザーが次にすること: e2eを動かす\.mjs route-preparation-env の標準エラーを確かめてから、もう一度実行する。$/m);
});

test('ない物があって 127 で終わったときは、止まった step と 127 とない物の名前を出し、同じ step から呼び直せる', { skip: AJV_SKIP }, () => {
  const c = setup({
    'test-env node-version': [{ code: 127, stderr: '理由: ない物: node(版が合わない)。\nユーザーが次にすること: 聞いて入れる。\n' }, { code: 0, stdout: '22.22.3\n' }],
    '決まり/check-users-env.sql.mjs': [{ code: 5, stdout: JSON.stringify({ users: { users: [] }, running: null }) }],
  });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '4-6', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 1);
  const last = JSON.parse(r.stdout)['実行したコマンド'].at(-1);
  assert.deepEqual([last.step, last.終了コード], ['4-6', 127]);
  assert.match(r.stderr, /^理由: ない物: node/m);
  const again = run(c, '4-6');
  assert.equal(JSON.parse(again.stdout)['次の step'], '4-10', again.stderr);
});

test('SKILL.md の step の番号を渡すと終了コード 2 で、何も実行しない', () => {
  const c = setup({});
  for (const n of ['4-1', '2-4', '6-4', '6-5']) {
    const r = run(c, n, '--set', `アプリのリポジトリのパス=${c.app}`);
    assert.equal(r.status, 2, n);
    // 理由に、流れのファイルの名前が出ることを確かめるため
    assert.match(r.stderr, /流れ.md/);
  }
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
});

test('足りない値は、終了コード 2 で、値の名前と --set の渡し方を出す', { skip: AJV_SKIP }, () => {
  const c = setup({});
  let r = run(c, '5-18');
  assert.equal(r.status, 2);
  // 足りない値の名前と渡し方が出ることを確かめるため
  assert.match(r.stderr, /足りない値: アプリのリポジトリのパス。渡し方: --set アプリのリポジトリのパス=<値>/);
  r = run(c, '3-3', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 2);
  // 始めた時刻の渡し方が出ることを確かめるため
  assert.match(r.stderr, /--set phase 2 を始めた時刻=/);
  r = run(c, '4-15', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 2);
  // 足りないファイルと、作る step が出ることを確かめるため
  assert.match(r.stderr, /足りないファイル: .*準備情報\.json。渡し方: step 4-1 で/);
});

test('書く先の比べた結果は、最後に比べた結果を使い、この実行で書いた の印を残し、--written は印を持つパスにだけ付く', { skip: AJV_SKIP }, () => {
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
    'write-prep-templates.mjs': [{ code: 4, stdout: '上書き: lib/run-e2e.mjs\n' }],
    '決まり/write-prep-decision-files.sql.mjs': [{ code: 4, stdout: '上書き: lib/users.mjs\n' }],
  }));
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '準備のファイルの決定.json', {});
  const base = ['--set', `アプリのリポジトリのパス=${c.app}`];
  let r = run(c, '4-25', ...base);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-2');
  assert.deepEqual(calls(c)[0].args.filter((a) => a === '--written'), [], '初めは印がない');
  assert.deepEqual(calls(c)[0].args, ['--write', path.join(c.work, '準備情報.json'), c.e2e]);
  r = run(c, '5-10', ...base);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-14');
  let v = values(c)['書く先の比べた結果'];
  assert.deepEqual(v['info/準備情報.json'], { 結果: '違う', この実行で書いた: true });
  assert.deepEqual(v['reports/準備情報.html'], { 結果: '同じ', この実行で書いた: false });
  assert.deepEqual(values(c)['手順書で進められなかった点'], ['w1']);
  r = run(c, '4-25', ...base);
  assert.equal(r.status, 0, r.stderr);
  const args = calls(c).filter((x) => x.name === 'build-preparation-info.mjs' && x.args[0] === '--write')[1].args;
  assert.deepEqual(args.slice(0, 3), ['--write', '--written', info]);
  assert.equal(args.filter((a) => a === '--written').length, 1);
  v = values(c)['書く先の比べた結果'];
  assert.deepEqual(v['info/準備情報.json'], { 結果: '同じ', この実行で書いた: true }, '「同じ」で比べ直しても印は残る');
});

test('上書きを聞く step で止まるときは、上書きするパスを表示に出し、5-1 には工程を渡さない', { skip: AJV_SKIP }, () => {
  const c = setup({ 'write-prep-templates.mjs': [{ code: 4, stdout: '上書き: lib/run-e2e.mjs\n' }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '5-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['次の step'], '5-2');
  assert.deepEqual(out['表示'], ['上書き: lib/run-e2e.mjs']);
  assert.deepEqual(calls(c)[0].args, [c.e2e, '実行のたびに立てて止める', path.join(c.work, 'この実行で書いたファイル.json')]);
  assert.equal(values(c)['書く先の比べた結果']['lib/run-e2e.mjs'].結果, '違う');
});

test('5-1 の比べた結果の「(プロジェクトが持つ。書かない)」の添え書きは、そのまま残す(step 5-28 が行き先を分けるため)', { skip: AJV_SKIP }, () => {
  const c = setup({ 'write-prep-templates.mjs': [{ code: 0, stdout: JSON.stringify({ compared: { 'lib/users.mjs': '同じ(プロジェクトが持つ。書かない)', 'lib/run-e2e.mjs': '違う' }, written: ['lib/run-e2e.mjs'], parts: [], templateNewer: [] }) }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '5-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(values(c)['書く先の比べた結果']['lib/users.mjs'].結果, '同じ(プロジェクトが持つ。書かない)');
  assert.equal(values(c)['書く先の比べた結果']['lib/run-e2e.mjs'].結果, '違う');
});

test('5-6 は、環境.facts の行「使う node のパスと版」の node のフォルダを渡す', { skip: AJV_SKIP }, () => {
  const c = setup({ 'install-e2e-and-deps.mjs': [{ code: 0 }] });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '依存と e2e の入れ方.json', {});
  const r = run(c, '5-6', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-7');
  assert.equal(calls(c)[0].args[2], '/opt/node22/bin');
});

test('5-10 が形に合わない(終了コード 1)ときは、欄ごとの行を「準備の確かめの違反」にして 5-11 で止まる', { skip: AJV_SKIP }, () => {
  const c = setup({ 'build-preparation-info.mjs': [{ code: 1, stdout: '$.categories.環境: 形が違う\n$.meta: 欄がない\n' }] });
  writeTmp(c, '準備情報.json', prepInfo);
  const r = run(c, '5-10', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-11');
  assert.deepEqual(values(c)['準備の確かめの違反'], ['$.categories.環境: 形が違う', '$.meta: 欄がない']);
});

test('一時フォルダの JSON を読めないときは、読めないファイルと渡し方を出して終了コード 2 で終わる', { skip: AJV_SKIP }, () => {
  const c = setup({});
  writeTmp(c, '準備情報.json', '{ 壊れた');
  const r = run(c, '5-1', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(r.status, 2);
  // 読めないファイルの行が出ることを確かめるため
  assert.match(r.stderr, /^読めないファイル: /m);
  writeTmp(c, '手順の進め方の値.json', '{ 壊れた');
  const b = run(c, '5-1');
  assert.equal(b.status, 2);
  // 2 つ目の実行でも、読めないファイルの行が出ることを確かめるため
  assert.match(b.stderr, /^読めないファイル: /m);
});

test('4-15 は使う利用者の種類を値にして 4-16 で止まり、4-17 は件数の JSON を値にして 4-18 で止まる', { skip: AJV_SKIP }, () => {
  const c = setup({
    'route-preparation-env.mjs': [{ code: 5, stdout: '既にある利用者\n' }],
    'test-env measure-login': [{ code: 5, stdout: JSON.stringify({ ログイン: 'できなかった', 理由: '状態 401' }) }],
  });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, 'ログインの手段.json', {});
  let r = run(c, '4-15', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-16', r.stderr);
  assert.equal(values(c)['ログインに使う利用者'], '既にある利用者');
  r = run(c, '4-17');
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-18', r.stderr);
  assert.equal(values(c)['ログインの前とあとの件数'].理由, '状態 401');
  r = run(c, '4-15');
  assert.equal(values(c)['ログインの前とあとの件数'], null, '前の回の件数を残さない');
});

test('4-19 は 1 万字の行の結果を値にして 4-20 へ進み、4-23 は step 4-24 の回答を渡す', { skip: AJV_SKIP }, () => {
  const c = setup({
    'test-env long-rows': [{ code: 5, stdout: JSON.stringify({ 受け付けた: 'いいえ', 理由: '索引の大きさ' }) }],
    'route-preparation-env.mjs': [{ code: 5, stdout: '止めない\n' }],
  });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '追加する利用者とデータの決定.json', {});
  let r = run(c, '4-19', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-22', r.stderr);
  assert.equal(values(c)['1 万字の行の結果'].受け付けた, 'いいえ');
  r = run(c, '4-23');
  assert.equal(calls(c).find((x) => x.args[0] === 'ask').args.at(-1), 'なし');
  r = run(c, '4-23', '--set', 'step 4-24 の回答=追加した');
  assert.equal(calls(c).filter((x) => x.args[0] === 'ask').at(-1).args.at(-1), '追加した');
});

test('--set 書く先の比べた結果に加える は、置き換えずにパスごとに追加し、印を残す', { skip: AJV_SKIP }, () => {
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

test('--set が一覧にない名前を渡すと、終了コード 2 で、何も実行しない', { skip: AJV_SKIP }, () => {
  const c = setup({});
  const r = run(c, '5-16', '--set', `アプリのリポジトリのパス=${c.app}`, '--set', '知らない値=1');
  assert.equal(r.status, 2);
  // 渡した名前が出ることを確かめるため
  assert.match(r.stderr, /知らない値/);
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
});

test('4-6 は node のフォルダを渡し、4-13 と 4-14 は追加した結果と、追加できない件を除いたない利用者を値にする', { skip: AJV_SKIP }, () => {
  const c = setup({
    'test-env node-version': [{ code: 0, stdout: '22.22.3\n' }],
    '決まり/check-users-env.sql.mjs': [{ code: 5, stdout: JSON.stringify({ users: { users: [] }, running: null }) }],
    'test-env add-users': [{ code: 0, stdout: JSON.stringify({ 追加した結果: [{ 名前: 'TANAKA', 終了コード: 0 }], 追加できない利用者: [{ 名前: 'SATO', 理由: '手段がない' }] }) }],
    'test-env find-users': [{ code: 0, stdout: JSON.stringify({ ない利用者: ['SATO', 'ITO'] }) }],
    'route-preparation-env.mjs': [{ code: 6, stdout: '数えない\n' }],
  });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '利用者の確かめ方.json', {});
  writeTmp(c, '追加する利用者とデータの決定.json', {});
  let r = run(c, '4-6', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-10', r.stderr);
  assert.deepEqual(calls(c)[0].args, ['node-version', '/opt/node22/bin']);
  r = run(c, '4-13');
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-18', r.stderr);
  assert.deepEqual(calls(c).filter((x) => /^test-env (add|find)-users$/.test(x.name)).map((x) => x.args[0]), ['add-users', 'find-users']);
  assert.deepEqual(values(c)['追加したあとも環境にない利用者とデータ'], ['ITO']);
  assert.equal(values(c)['追加した結果'][0].名前, 'TANAKA');
});

test('5-12 は、移し方のファイルがあるときだけ --migration を渡し、5-20 は示された置き場を渡す', { skip: AJV_SKIP }, () => {
  const c = setup({ '決まり/write-prep-decision-files.sql.mjs': [{ code: 6, stdout: '前の版の印: lib/data.ts\n' }, { code: 4, stdout: '上書き: lib/data.ts\n' }], 'run-e2e-doctor.mjs': [{ code: 5, stdout: JSON.stringify({ 'ブラウザの入れ方': '入れる', 'doctor の終了コード': 1 }) }] });
  writeTmp(c, '準備情報.json', prepInfo);
  writeTmp(c, '準備のファイルの決定.json', {});
  let r = run(c, '5-12', '--set', `アプリのリポジトリのパス=${c.app}`);
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-13', r.stderr);
  assert.equal(calls(c)[0].args.some((a) => a.startsWith('移し方=')), false);
  writeTmp(c, '前の版の data.ts の移し方.json', {});
  r = run(c, '5-12');
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-14', r.stderr);
  assert.deepEqual(calls(c)[1].args.slice(-1), [`移し方=${path.join(c.work, '前の版の data.ts の移し方.json')}`]);
  writeTmp(c, 'ブラウザの置き場.json', { 置き場: '/opt/b', 引用: 'x' });
  r = run(c, '5-20');
  assert.equal(JSON.parse(r.stdout)['次の step'], '5-21', r.stderr);
  assert.deepEqual(calls(c)[2].args, [c.e2e, '--browsers-path', '/opt/b']);
});
