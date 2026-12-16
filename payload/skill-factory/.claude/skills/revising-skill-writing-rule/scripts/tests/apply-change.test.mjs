#!/usr/bin/env node
// 目的: apply-change.mjs が、--承認 がないときに書く中身を作らずに 4 と上書きするパスを出し、--承認 で最終出力の置き場に書かずに、規約の一式、参照のあるスキルのファイル、設計書の順の書く一覧と書く中身を一時フォルダの中に作り、書く中身が、観点を直した規則と参照、消すときの番号の振り直しと消した規則の記録の 1 件、雛形の章「全スキル共通の決まり」を変えたときのスキルの写し、語の定義の表に追加した新しい語を持ち、設計書に「決定の記録」の表がないときに書く中身を作らずに 1 と中止の 2 行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の apply-change.mjs、find-rule-set.mjs、find-references.mjs、見本/入力/ と見本/結果/ の下のファイル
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
const script = path.join(here, '..', 'apply-change.mjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'apply-change-')));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const sample = (name) => JSON.parse(fs.readFileSync(path.join(here, '見本', '結果', `${name}.json`), 'utf8'));
const DESIGN = '設計書/スキル作成の規約の設計書.md';
let n = 0;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const snapshot = (d) => Object.fromEntries(walk(d).filter((f) => !f.includes(`${path.sep}tmp${path.sep}`)).map((f) => [f, fs.readFileSync(f, 'utf8')]));
const setup = (position = {}, rule = {}) => {
  const work = path.join(root, `case-${++n}`);
  fs.cpSync(path.join(here, '見本', '入力'), work, { recursive: true });
  const tmp = path.join(work, 'tmp'); fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(tmp, '変更の位置.json'), JSON.stringify({ ...sample('変更の位置'), ...position }));
  fs.writeFileSync(path.join(tmp, '書き直し後の規則の文.json'), JSON.stringify({ ...sample('書き直し後の規則の文'), ...rule }));
  for (const s of [['find-rule-set.mjs', tmp, '規約の一式', 'スキル'], ['find-references.mjs', tmp]]) spawnSync(process.execPath, [path.join(here, '..', s[0]), ...s.slice(1)], { cwd: work });
  return { work, tmp };
};
const run = (c, ...a) => spawnSync(process.execPath, [script, c.tmp, DESIGN, ...a], { cwd: c.work, encoding: 'utf8' });
const result = (c) => JSON.parse(fs.readFileSync(path.join(c.tmp, '書き換えの結果.json'), 'utf8'));
const rel = (c, p) => path.relative(c.work, p);
// 書く一覧の書く先ごとの書く中身を、相対パスをキーにして返す
const contents = (c) => Object.fromEntries(result(c).書く一覧.map((x) => [rel(c, x.書く先), fs.readFileSync(x.中身, 'utf8')]));
const RULES = '規約の一式/skill-writing-rule/skill-writing-rule.md';

test('--承認 がないときは、書く中身を作らずに 4 と上書きするパスを出す', () => {
  const c = setup();
  const before = snapshot(c.work);
  const r = run(c);
  assert.equal(r.status, 4);
  assert.deepEqual(r.stdout.trim().split('\n'), [RULES, '規約の一式/skill-template-rule/skill-template-rule.md', 'スキル/summarizing-logs/SKILL.md']);
  assert.deepEqual(snapshot(c.work), before);
  assert.equal(fs.existsSync(path.join(c.tmp, '書く中身')), false);
});

test('--承認 で、最終出力の置き場に書かずに、規約の一式、スキルのファイル、設計書の順の書く一覧と書く中身を作る', () => {
  const c = setup();
  const before = snapshot(c.work);
  const r = run(c, '--承認');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(snapshot(c.work), before);
  const res = result(c);
  assert.deepEqual(res.書く一覧.map((x) => rel(c, x.書く先)), [RULES, '規約の一式/skill-template-rule/skill-template-rule.md', 'スキル/summarizing-logs/SKILL.md', DESIGN]);
  assert.ok(res.書く一覧.every((x) => path.isAbsolute(x.書く先) && x.中身.startsWith(path.join(c.tmp, '書く中身') + path.sep)));
  assert.deepEqual(JSON.parse(r.stdout), res.書く一覧);
  assert.deepEqual(res.変更なし, []);
  const t = contents(c);
  assert.match(t[RULES], /^### 規則2-2:SKILL\.md の使わない語$/m);
  assert.doesNotMatch(t[RULES], /語と行の繰り返し/);
  assert.match(t['スキル/summarizing-logs/SKILL.md'], /規則「SKILL\.md の使わない語」/);
  assert.equal(t[DESIGN].trim().split('\n').at(-1), sample('書き直し後の規則の文').決定の記録の行);
});

test('消すときは、規則と前の空行を消して番号を振り直した中身と、章「記録」の末尾に 1 件を追加した消した規則の記録の中身を作る', () => {
  const rec = { 消した日: '2026-12-09', 規約集と観点: 'skill-writing-rule 規則「SKILL.md の目的の行」', 原文: '### 規則2-1:SKILL.md の目的の行\n- 判定の仕方: 機械的', 理由: '重なるため。', 根拠にした事実: '規則2-3 が持つ。', 置き換え先: 'なし。', 決めた人: 'ユーザーの決定。' };
  const c = setup({ 変更の種類: '消す', 位置: { 行の番号: 31, 引用: '### 規則2-1:SKILL.md の目的の行' }, 規則の番号: '2-1', 観点: 'SKILL.md の目的の行', 直したあとの観点: 'なし' }, { 規則の文: 'なし', 消した規則の記録: rec });
  const r = run(c, '--承認');
  assert.equal(r.status, 0, r.stderr);
  const t = contents(c);
  assert.doesNotMatch(t[RULES], /目的の行/);
  assert.match(t[RULES], /SKILL.md に書く中身を決めるとき。\n\n### 規則2-1:SKILL\.md の語と行の繰り返し\n/);
  assert.match(t[RULES], /^### 規則2-2:SKILL\.md の使い方の例$/m);
  assert.equal(Object.keys(t).at(-1), '設計書/消した規則の記録.md');
  assert.match(t['設計書/消した規則の記録.md'], /決めた人: AI の提案をユーザーが承認した。\n\n### 2026-12-09 skill-writing-rule 規則「SKILL\.md の目的の行」\n\n- 消した規則の原文:\n  > ### 規則2-1:SKILL\.md の目的の行\n  > - 判定の仕方: 機械的\n- 理由: 重なるため。\n/);
});

test('雛形の章「全スキル共通の決まり」に追加すると、スキルの全スキル共通の決まり.md の写しと、新しい語を追加した語の定義の表の中身を作る', () => {
  const c = setup(
    { 置き場のファイル: '雛形', 変更の種類: '追加する', 形: '行', 置く規約か節: '章「全スキル共通の決まり」', 位置: { 行の番号: 28, 引用: '実行の途中のどの時点でも、ユーザーからの質問に回答する。' }, 規則の番号: 'なし', 観点: 'なし', 直したあとの観点: 'なし', 参照の修正の要否: '要らない' },
    { 規則の文: ['実行者は、質問に回答したあと、止まっていた step から続ける。'], 新しい語: { 語: '実行者', 意味: '手順を行う AI', 行: '| 実行者 | 手順を行う AI |', 位置: { 行の番号: 25, 引用: '| 最終出力 | スキルが終わったときに残る成果物 |' } } },
  );
  const r = run(c, '--承認');
  assert.equal(r.status, 0, r.stderr);
  const t = contents(c);
  assert.match(t['スキル/summarizing-logs/references/全スキル共通の決まり.md'], /回答する。\n実行者は、質問に回答したあと、止まっていた step から続ける。\n$/);
  assert.match(t['規約の一式/skill-template/skill-template.md'], /回答する。\n実行者は、質問に回答したあと、止まっていた step から続ける。\n````/);
  assert.match(t[RULES], /\| 最終出力 \| スキルが終わったときに残る成果物 \|\n\| 実行者 \| 手順を行う AI \|\n/);
});

test('設計書に「決定の記録」の表がないときは、書く中身を作らずに 1 と中止の 2 行で、引数がないときは 2 で終わる', () => {
  const c = setup();
  fs.writeFileSync(path.join(c.work, DESIGN), '# 設計書\n\n本文\n');
  const before = snapshot(c.work);
  const r = run(c, '--承認');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 設計書\/スキル作成の規約の設計書\.md に「決定の記録」の表がない。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: 設計書に「決定の記録」の表を作ってから、もう一度実行する。$/m);
  assert.deepEqual(snapshot(c.work), before);
  assert.equal(fs.existsSync(path.join(c.tmp, '書く中身')), false);
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
