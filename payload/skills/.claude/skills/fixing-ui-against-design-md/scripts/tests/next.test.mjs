#!/usr/bin/env node
// 目的: next.mjs の step の定義が流れ.md の step とそろい、行き先が流れ.md か SKILL.md の step を指すことと、偽のスクリプトを持つ一時のスキルのフォルダで実行して SKILL.md の step で止まり、書いたファイルのパスを値に持つこと、中止の 2 行を写すこと、値のファイルと --set の値が形に合わないときと、呼び出しの誤りで終了コード 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の next.mjs、2 つ上の SKILL.md と assets/手順の進め方/流れ.md と、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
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

// step の見出しの行から、番号を取り出す
const headings = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/^### step (\d+-\d+) /gm)].map((m) => m[1]);

// 偽のスクリプトは、受けた引数を <スキル>/calls.jsonl に 1 行ずつ追加し、<スキル>/behavior.json の、スクリプトの名前の {stdout, stderr, code} を返す
const FAKE = `import fs from 'node:fs'; import path from 'node:path';
const dir = process.argv[1].slice(0, process.argv[1].lastIndexOf('/scripts/')).replace(/共通$/, 'skill'); const name = path.basename(process.argv[1]);
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ name, args: process.argv.slice(2) }) + '\\n');
const b = JSON.parse(fs.readFileSync(path.join(dir, 'behavior.json'), 'utf8'));
const x = b[name] || { code: 0 };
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
  return { dir, work, root };
};
const run = (c, step, ...a) => spawnSync(process.execPath, [script, 'next', c.work, step, ...a], { encoding: 'utf8', cwd: c.root, env: { ...process.env, FIXING_UI_AGAINST_DESIGN_MD_SKILL_DIR: c.dir } });
const calls = (c) => fs.readFileSync(path.join(c.dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const values = (c) => JSON.parse(fs.readFileSync(path.join(c.work, '手順の進め方の値.json'), 'utf8'));
const outOf = (r) => JSON.parse(r.stdout);

test('流れ.md の step の番号の集合が、next.mjs の step の定義の番号の集合と同じ', () => {
  const flow = headings(path.join(skill, 'assets', '手順の進め方', '流れ.md'));
  assert.equal(flow.length, 1);
  // 並びの違いを、集合の違いとしないため
  assert.deepEqual([...flow].sort(), Object.keys(STEPS).sort());
});

test('step の定義の行き先は、すべて流れ.md の step か SKILL.md の step で、SKILL.md の step と流れ.md の step は重ならない', () => {
  const inSkill = new Set(headings(path.join(skill, 'SKILL.md')));
  for (const [n, d] of Object.entries(STEPS)) {
    assert.equal(inSkill.has(n), false, `step ${n} が SKILL.md にもある`);
    for (const to of destinations(d)) assert.ok(STEPS[to] || inSkill.has(to), `step ${n} の行き先 ${to} が、どちらにもない`);
  }
});

test('3-10 は一時フォルダのパスを渡して 直しを書く.mjs を実行し、書いたファイルのパスを値に持って 3-11 で止まる', { skip: AJV_SKIP }, () => {
  const c = setup({ '直しを書く.mjs': { code: 0, stdout: '書いた: /p/a.css\n書いた: /p/b.tsx\n' } });
  const r = run(c, '3-10');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(outOf(r)['次の step'], '3-11');
  assert.deepEqual(calls(c)[0].args, ['指摘', '書く', c.work]);
  assert.deepEqual(values(c)['直した画面のファイルのパスの一覧'], ['/p/a.css', '/p/b.tsx']);
});

test('スクリプトが中止の 2 行を出して止まると、その 2 行を写して終了コード 1 で中止する', { skip: AJV_SKIP }, () => {
  const c = setup({ '直しを書く.mjs': { code: 1, stderr: '理由: /p/a.css を書けない。\nユーザーが次にすること: 権限を確かめる。\n' } });
  const r = run(c, '3-10');
  assert.equal(r.status, 1);
  assert.equal(outOf(r)['次の step'], '中止');
  assert.equal(r.stderr, '理由: /p/a.css を書けない。\nユーザーが次にすること: 権限を確かめる。\n');
});

test('2 行を出さずに止まったスクリプトは、終了コードと標準エラーの 1 行目で 2 行を作る', { skip: AJV_SKIP }, () => {
  const c = setup({ '直しを書く.mjs': { code: 2, stderr: '呼び出しの誤り: x\n' } });
  const r = run(c, '3-10');
  assert.equal(r.status, 1);
  // 理由が、step の番号、スクリプトの名前、終了コード、標準エラーの 1 行目を持つことを見る
  assert.match(r.stderr, /^理由: step 3-10 の 直しを書く\.mjs が終了コード 2 で終わった\(呼び出しの誤り: x\)。\nユーザーが次にすること: /);
});

test('値のファイルと --set の値が形に合わないときは、スクリプトを実行せずに終了コード 2 で、外れの行と 2 行を出し、値のファイルを変えない', { skip: AJV_SKIP }, () => {
  const file = (c) => path.join(c.work, '手順の進め方の値.json');
  const c = setup({});
  const r = run(c, '3-10', '--set', 'ほか=1');
  assert.equal(r.status, 2);
  // 外れの行が、渡した値の名前から始まることを見る
  assert.match(r.stderr, /^\/ほか: /m);
  // 2 行の理由が、--set の値の外れであることを見る
  assert.match(r.stderr, /^理由: 呼び出しの誤り: --set で渡した値が、形に合わない.*\nユーザーが次にすること: .+/m);
  assert.equal(fs.existsSync(file(c)), false);
  fs.writeFileSync(file(c), '{"直した画面のファイルのパスの一覧":"/p/a.css"}');
  const r2 = run(c, '3-10');
  assert.equal(r2.status, 2);
  // 次にすることが、値のファイルの直し方を示すことを見る
  assert.match(r2.stderr, /^理由: 読めないファイル: .+\nユーザーが次にすること: .+を形のファイル 手順の進め方の値\.schema\.json に合う JSON に直すか消してから/m);
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
});

test('SKILL.md の step の番号、一時フォルダがない、--set の形が違うときは、終了コード 2', () => {
  const c = setup({});
  assert.equal(run(c, '3-11').status, 2);
  assert.equal(spawnSync(process.execPath, [script, 'next', path.join(tmp, 'ない'), '3-10'], { encoding: 'utf8' }).status, 2);
  assert.equal(run(c, '3-10', '--set', 'x').status, 2);
  assert.equal(fs.existsSync(path.join(c.dir, 'calls.jsonl')), false);
});
