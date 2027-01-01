#!/usr/bin/env node
// 目的: show-plan.mjs が、見本の結果の JSON で、見出し「変更の案」と 8 つの行と前の文と後の文と最後の 1 行を出し、依頼を変える案と消す規則への参照があるときに添える行を出し、材料を読めないときに 1、引数の誤りで 2 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-plan.mjs、find-rule-set.mjs、find-references.mjs、見本/入力/ と見本/結果/ の下のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'show-plan.mjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-plan-')));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const sample = (name) => JSON.parse(fs.readFileSync(path.join(here, '見本', '結果', `${name}.json`), 'utf8'));
let n = 0;
const setup = (sorting = {}, position = {}) => {
  const work = path.join(root, `case-${++n}`);
  fs.cpSync(path.join(here, '見本', '入力'), work, { recursive: true });
  const tmp = path.join(work, 'tmp'); fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, '仕分けの結果.json'), JSON.stringify({ ...sample('仕分けの結果'), ...sorting }));
  fs.writeFileSync(path.join(tmp, '変更の位置.json'), JSON.stringify({ ...sample('変更の位置'), ...position }));
  fs.writeFileSync(path.join(tmp, '書き直し後の規則の文.json'), JSON.stringify(sample('書き直し後の規則の文')));
  for (const s of [['find-rule-set.mjs', tmp, '規約の一式', 'スキル'], ['find-references.mjs', tmp]]) spawnSync(process.execPath, [path.join(here, '..', s[0]), ...s.slice(1)], { cwd: work });
  return { work, tmp };
};
const run = (c, req = '観点を直して') => spawnSync(process.execPath, [script, c.tmp, req], { cwd: c.work, encoding: 'utf8' });

test('見本の結果で、見出しと 8 つの行と、前の文と後の文の続きの行と、最後の 1 行を出す', () => {
  const c = setup();
  const r = run(c);
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout.split('\n');
  assert.equal(out[0], '**変更の案**');
  for (const label of ['元の依頼と種類', '確かめた結果と依頼を変える案', 'この回で扱わない決まり', '置き場と位置', '前の文', '後の文', '新しい語と決定の記録の行', '観点と参照']) {
    assert.ok(out.some((l) => l.startsWith(`- ${label}: `)), label);
  }
  assert.ok(out.includes('- 前の文: ### 規則2-2:SKILL.md の語と行の繰り返し'));
  assert.ok(out.includes('  - 判定の仕方: 機械的'));
  assert.ok(out.includes('- 後の文: ### 規則2-2:SKILL.md の使わない語'));
  assert.match(r.stdout, /- 元の依頼と種類: 観点を直して、/);
  assert.match(r.stdout, /- この回で扱わない決まり: なし/);
  assert.match(r.stdout, /- 観点と参照: 規則「SKILL\.md の語と行の繰り返し」→規則「SKILL\.md の使わない語」、規約の一式\/skill-writing-rule/);
  assert.equal(out.filter((l) => l !== '').at(-1), '直したいときは、どこを、どのように直すかを回答に書いてください。');
  assert.doesNotMatch(r.stdout, /案を直す/);
});

test('依頼を変える案と、当たる規約か節と、消す規則への参照があるときは、添える行を出す', () => {
  const c = setup({ 依頼を変える案: ['既にある規則に入れる'] }, { 変更の種類: '消す', 直したあとの観点: 'なし', 当たる規約か節: '規約1:この規約集で使う語の定義' });
  const r = run(c);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /「案を直す」を選び、回答にその旨を書いてください。/);
  assert.match(r.stdout, /消す規則への参照の行は、ユーザーが直してください。/);
  assert.match(r.stdout, /内容が当たる規約か節: 規約1:この規約集で使う語の定義/);
});

test('材料を読めないときは 1、引数が足りないときは 2 で終わる', () => {
  const c = setup();
  fs.rmSync(path.join(c.tmp, '参照の一覧.json'));
  const r = run(c);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 変更の案の文面の材料を読めない/m);
  assert.equal(spawnSync(process.execPath, [script, c.tmp]).status, 2);
});
