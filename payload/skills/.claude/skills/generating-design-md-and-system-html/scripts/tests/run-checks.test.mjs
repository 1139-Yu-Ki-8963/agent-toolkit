#!/usr/bin/env node
// 目的: 決まり 決まり/check-design-md-draft.sql が、組み立てた下書きを Google の検査の道具(スキルの .tools/)と決まりで検査して 5 つの条件を出し、通るときは終了コード 0、通らないときは 5(--last のときは 1)を返し、決めた値で置き換わった既にある行と、直した箇所を数えないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/check-design-md-draft.sql と tool-facts.mjs と build-design-md.mjs と fix-draft.mjs と make-sample.mjs、スキルの .tools/
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../build-design-md.mjs';
import { writeFixture } from '../make-sample.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const S = [path.join(HERE, '..', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/check-design-md-draft.sql', '--事実', 'tool-facts.mjs'];
const TOOLS = path.join(HERE, '..', '..', '.tools');
const SKIP = AJV_SKIP || (fs.existsSync(path.join(TOOLS, 'node_modules', '@google', 'design.md', 'dist', 'linter', 'index.js')) ? false : '道具(.tools/)がない');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-run-checks-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const RECORD = fs.readFileSync(path.join(HERE, 'sample', '決定の記録.json'), 'utf8');

function setup(name, existing = null) {
  const project = path.join(D, name);
  const tmp = path.join(D, `${name}-tmp`);
  fs.mkdirSync(project, { recursive: true });
  fs.mkdirSync(tmp, { recursive: true });
  writeFixture(project);
  fs.writeFileSync(path.join(project, 'DESIGN.mdの決定の記録.json'), RECORD);
  if (existing) fs.writeFileSync(path.join(project, 'DESIGN.md'), existing);
  run(project, tmp);
  return { project, tmp };
}
const check = ({ project, tmp }, ...extra) => spawnSync(process.execPath, [...S, `tools:=${TOOLS}`, `tmp:=${tmp}`, `project:=${project}`, ...extra], { encoding: 'utf8' });

test('組み立てた下書きは、5 つの条件がすべて成り立つ', { skip: SKIP }, () => {
  const r = check(setup('a'));
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.pass, true);
  assert.deepEqual([j.errors, j.contrast.counts.new, j.missing.length, j.violations.length, j.unreflected.length], [0, 0, 0, 0, 0]);
});

test('検査の道具か Ajv 一式がないときは、検査し直しのときも、入れてよいかを聞く step へ進む終了コード 8', { skip: AJV_SKIP }, () => {
  const s = setup('no-tool');
  const none = path.join(D, 'ない');
  const at = (env, ...extra) => spawnSync(process.execPath, [...S, `tools:=${none}`, `tmp:=${s.tmp}`, `project:=${s.project}`, ...extra], { encoding: 'utf8', env: { ...process.env, ...env } });
  for (const r of [at({}), at({}, 'last:=1'), at({ SKILL_DATA_CHECK_TOOLS: none })]) {
    assert.equal(r.status, 8, r.stderr);
    assert.match(r.stderr, /1 回だけ聞き、入れて/);
  }
});

test('lint の error と、決定の記録の決定が下書きにないときは、条件が成り立たず、終了コード 5(--last のときは 1)を返す', { skip: SKIP }, () => {
  const s = setup('b');
  const f = path.join(s.tmp, 'DESIGN.mdの下書き.md');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('primary: "#1A5FB4"', 'primary: "赤い色!!"'));
  const r = check(s);
  assert.equal(r.status, 5);
  const j = JSON.parse(r.stdout);
  assert.ok(j.errors >= 1);
  assert.ok(j.unreflected.some((x) => /colors.primary/.test(x)));
  assert.equal(JSON.parse(fs.readFileSync(path.join(s.tmp, '検査の結果.json'), 'utf8')).pass, false);
  const last = check(s, 'last:=1');
  assert.equal(last.status, 1);
  assert.match(last.stderr, /^理由: DESIGN.md の下書きが、Google の検査の道具とスクリプトの検査を通らない/);
});

test('既にある DESIGN.md の行が消えたときは、missing に出る', { skip: SKIP }, () => {
  const base = setup('c');
  fs.copyFileSync(path.join(base.tmp, 'DESIGN.mdの下書き.md'), path.join(base.project, 'DESIGN.md'));
  const f = path.join(base.tmp, 'DESIGN.mdの下書き.md');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('  text: "#1A1A1C"\n', ''));
  const r = check(base);
  const j = JSON.parse(r.stdout);
  assert.ok(j.missing.some((m) => /text: "#1A1A1C"/.test(m.text)), r.stdout);
});

test('引数の誤りと下書きがないときは、終了コード 2 と中止の 2 行を出す', () => {
  const a = spawnSync(process.execPath, [...S, `tools:=${TOOLS}`], { encoding: 'utf8' });
  assert.equal(a.status, 2);
  assert.match(a.stderr, /^理由: .*\nユーザーが次にすること: /);
  const b = spawnSync(process.execPath, [...S, `tools:=${TOOLS}`, `tmp:=${path.join(D, 'ない')}`, `project:=${D}`], { encoding: 'utf8' });
  assert.equal(b.status, 2);
});

test('一時フォルダの JSON が形に合わないときと、今の形の DESIGN.md を lint できないときは、比べずに通さず、終了コード 2 で止まる', { skip: SKIP }, () => {
  const s = setup('broken');
  const build = path.join(s.tmp, '組み立ての記録.json');
  const good = fs.readFileSync(build, 'utf8');
  fs.writeFileSync(build, '{}');
  const a = check(s);
  assert.equal(a.status, 2);
  assert.match(a.stderr, /^理由: 組み立ての記録\.json が形のファイル 組み立ての記録\.schema\.json に合わない/);
  fs.writeFileSync(build, good);
  fs.writeFileSync(path.join(s.tmp, '直した箇所.json'), '[{"rule": 1}]');
  const b = check(s);
  assert.equal(b.status, 2);
  assert.match(b.stderr, /^理由: 直した箇所\.json が形のファイル/);
});
