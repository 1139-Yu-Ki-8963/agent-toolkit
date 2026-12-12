#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで、続けて実行して SKILL.md の step で止まること、値を次の step に渡すこと、中止の 2 行を写すこと、呼び出しの誤りと足りない値で終了コード 2 になること、問い合わせの条件が空でも step 3-9 を実行することを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の next.mjs、2 つ上の SKILL.md と assets/進め役/流れ.md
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

// 偽のスクリプトは、受けた引数を <スキル>/calls.jsonl に 1 行ずつ足し、<スキル>/behavior.json の、スクリプトの名前の配列の n 回目の {stdout, stderr, code} を返す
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
  return { dir, work };
};
const run = (c, ...a) => spawnSync(process.execPath, [script, c.work, ...a], { encoding: 'utf8', env: { ...process.env, GENERATING_E2E_USERS_TEMPLATE_SKILL_DIR: c.dir } });
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '進め役の値.json'), 'utf8'));
const base = ['--set', 'アプリのリポジトリのパス=/app', '--set', '出力先のフォルダ=/app/e2e/', '--set', 'ツールのフォルダのパス=/skill/.tools'];

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '進め役', '流れ.md'));
  assert.equal(flow.length, 9);
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of Object.values(d.next)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('DB の種類が なし のときは、3-2 の終了コード 3 から 3-4 へ続けて進み、3-4 の終了コード 3 で 3-8 に止まる', () => {
  const c = setup({
    'list-account-files.mjs': [{ code: 3, stdout: JSON.stringify({ files: [], fullList: '/t/読むファイルの一覧.json' }) }],
    'check-db-driver.mjs': [{ code: 3 }],
  });
  const r = run(c, '3-2', ...base, '--set', 'DB の種類=なし');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['次の step'], '3-8');
  assert.deepEqual(out['実行したコマンド'].map((x) => [x.step, x.終了コード]), [['3-2', 3], ['3-4', 3]]);
  assert.deepEqual(calls(c)[0].args, ['/app', '/app/e2e/', 'なし', '--out', c.work]);
  assert.deepEqual(calls(c)[1].args, ['なし', '/skill/.tools']);
  assert.deepEqual(values(c)['読むファイルの一覧'], []);
});

test('3-2 の files を「読むファイルの一覧」にして 3-3 で止まり、3-4 の結果を「DB のドライバの確かめの結果」にして 3-5 で止まる', () => {
  const c = setup({
    'list-account-files.mjs': [{ code: 0, stdout: JSON.stringify({ files: ['db/seed.sql'], fullList: '/t/x.json' }) }],
    'check-db-driver.mjs': [{ code: 1, stdout: JSON.stringify({ driver: 'pg', version: '8.13.1', installed: false }) }],
  });
  let r = run(c, '3-2', ...base, '--set', 'DB の種類=PostgreSQL', '--set', '環境変数の名前=E2E_READ_DB_URL');
  assert.equal(JSON.parse(r.stdout)['次の step'], '3-3', r.stderr);
  assert.deepEqual(JSON.parse(r.stdout)['値']['読むファイルの一覧'], ['db/seed.sql']);
  r = run(c, '3-4');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '3-5');
  assert.deepEqual(JSON.parse(r.stdout)['値']['DB のドライバの確かめの結果'], { driver: 'pg', version: '8.13.1', installed: false });
});

test('3-9 は、問い合わせの条件がないときに空の字を渡し、3-10 へ続けて 4-1 で止まり、要約を「集めたアカウントの一覧の要約」にする', () => {
  const c = setup({ 'read-db-users.mjs': [{ code: 0 }], 'merge-accounts.mjs': [{ code: 0, stdout: JSON.stringify({ count: 2, displayFiles: ['/t/a-001.txt'] }) }] });
  fs.writeFileSync(path.join(c.work, '集めたアカウントの結果.json'), '{}');
  const r = run(c, '3-9', ...base, '--set', 'DB の種類=SQLite', '--set', '環境変数の名前=E2E_READ_DB_URL');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['次の step'], '4-1');
  assert.deepEqual(calls(c)[0].args, ['SQLite', 'E2E_READ_DB_URL', path.join(c.work, '集めたアカウントの結果.json'), '/skill/.tools', '/app', '']);
  assert.deepEqual(calls(c)[1].args, [c.work]);
  assert.equal(values(c)['集めたアカウントの一覧の要約'].count, 2);
});

test('5-1 から 5-2 へ進み、5-2 が書かなかった(終了コード 1)ときは、上書きするパスを表示に出して 5-3 で止まる', () => {
  const c = setup({
    'build-outputs.mjs': [{ code: 0 }],
    'place-outputs.mjs': [{ code: 1, stdout: JSON.stringify({ overwrite: ['/app/e2e/users.env.template'], results: [] }) }],
  });
  fs.writeFileSync(path.join(c.work, '集めたアカウントの一覧.json'), '{}');
  const r = run(c, '5-1', ...base);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out['次の step'], '5-3');
  assert.deepEqual(out['表示'], ['上書きするパス: /app/e2e/users.env.template']);
  assert.deepEqual(calls(c)[0].args, [path.join(c.work, '集めたアカウントの一覧.json'), path.join(c.work, 'out')]);
  assert.deepEqual(calls(c)[1].args, [path.join(c.work, 'out'), '/app/e2e/']);
  assert.deepEqual(values(c)['比べた結果'].overwrite, ['/app/e2e/users.env.template']);
});

test('5-4 は --overwrite を付けて 6-1 で止まる', () => {
  const c = setup({ 'place-outputs.mjs': [{ code: 0, stdout: JSON.stringify([{ file: 'users.env.template', target: '/app/e2e/users.env.template', state: '違う' }]) }] });
  const r = run(c, '5-4', ...base);
  assert.equal(JSON.parse(r.stdout)['次の step'], '6-1', r.stderr);
  assert.equal(calls(c)[0].args.at(-1), '--overwrite');
});

test('スクリプトが中止の 2 行を出して 0 でない終了コードで終わると、その 2 行を写して終了コード 1 で終わる', () => {
  const c = setup({ 'merge-accounts.mjs': [{ code: 1, stderr: 'ほかの行\n理由: 既存のアカウントが見つからない(まとめたアカウントが 0 件)。\nユーザーが次にすること: 渡してから、もう一度実行する。\n' }] });
  fs.writeFileSync(path.join(c.work, '集めたアカウントの結果.json'), '{}');
  const r = run(c, '3-10');
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: 既存のアカウントが見つからない(まとめたアカウントが 0 件)。\nユーザーが次にすること: 渡してから、もう一度実行する。\n');
  assert.equal(JSON.parse(r.stdout)['次の step'], '中止');
});

test('スクリプトが中止の 2 行を出さないときは、step の番号とスクリプトの名前と終了コードの 2 行を出す', () => {
  const c = setup({ 'check-db-driver.mjs': [{ code: 2, stderr: '読めない\n' }] });
  const r = run(c, '3-6', ...base, '--set', 'DB の種類=MySQL');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: step 3-6 の check-db-driver.mjs が終了コード 2 で終わった\(読めない\)。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: check-db-driver.mjs の標準エラーを確かめてから、もう一度実行する。$/m);
});

test('SKILL.md の step の番号を渡すと終了コード 2 で、何も実行しない', () => {
  const c = setup({});
  for (const n of ['3-3', '4-1', '6-2', '7-1']) {
    const r = run(c, n);
    assert.equal(r.status, 2, n);
    assert.match(r.stderr, /流れ.md/);
  }
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
});

test('足りない値と足りないファイルは、終了コード 2 で、名前と渡し方を出す', () => {
  const c = setup({});
  let r = run(c, '3-2');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りない値: アプリのリポジトリのパス。渡し方: --set アプリのリポジトリのパス=<値>/);
  r = run(c, '3-10');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /足りないファイル: .*集めたアカウントの結果\.json。渡し方: step 3-8 で/);
  fs.writeFileSync(path.join(c.work, '進め役の値.json'), '{ 壊れた');
  r = run(c, '3-2');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^読めないファイル: /m);
});

test('スクリプトの出力の形が違うときも、中止の 2 行を出して終了コード 1 で終わる', () => {
  const c = setup({ 'place-outputs.mjs': [{ code: 1, stdout: JSON.stringify({ overwrite: 5 }) }] });
  const r = run(c, '5-2', ...base);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: step 5-2 の値かファイルを読めない\(.+\)。\nユーザーが次にすること: .+\n$/);
  assert.equal(JSON.parse(r.stdout)['次の step'], '中止');
});
