#!/usr/bin/env node
// 目的: check-photo-judgement.mjs が、写真の判定.json を、形、画面ごとに 1 件の判定、直した指摘の番号が判定に入ること、判定「崩れている」が指摘の番号を持つことで確かめ、外れで終了コード 1、呼び出しの誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-photo-judgement.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';
import { fixedNumbers, problems, settleSame } from '../check-photo-judgement.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-photo-judgement.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-photo-judgement-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const PLAN = { files: [{ status: '書く', fixes: [{ number: 1 }, { number: 3 }] }, { status: '変更なし', fixes: [{ number: 9 }] }] };
const LIST = { 画面: [{ 画面のパス: '/a', 後の写真: '写真/後-001.png' }, { 画面のパス: '/b', 後の写真: '写真/後-002.png' }] };
const ok = (path0, numbers, kind = '直したあとの見た目のとおり') => ({ 画面のパス: path0, 比べた所: '見出し', 判定: kind, 理由: '写真で見た事実', 指摘の番号: numbers });
const make = (judgement, list = LIST, plan = PLAN) => {
  const t = fs.mkdtempSync(path.join(base, 'c-'));
  fs.writeFileSync(path.join(t, '写真の判定.json'), JSON.stringify(judgement));
  fs.writeFileSync(path.join(t, '写真の一覧.json'), JSON.stringify(list));
  fs.writeFileSync(path.join(t, '直しの案.json'), JSON.stringify(plan));
  return t;
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

test('直した指摘の番号は、書くファイルの fixes だけを小さい順に数える', () => {
  assert.deepEqual(fixedNumbers(PLAN), [1, 3]);
});

test('画面ごとの判定があり、直した指摘のすべての番号が入るときは、外れがない', () => {
  assert.deepEqual(problems({ 判定: [ok('/a', [1]), ok('/b', [3], '決まらない')] }, LIST, PLAN), []);
});

test('画面の判定がない、2 件ある、直した指摘が入らない、直した指摘にない番号、崩れているのに番号が空のときは、外れを出す', () => {
  const lines = problems({ 判定: [ok('/a', [1, 7]), ok('/a', [], '崩れている'), ok('/c', [])] }, LIST, PLAN).join('\n');
  assert.match(lines, /画面 \/b の判定がない/);
  assert.match(lines, /画面 \/a の判定が 2 件ある/);
  assert.match(lines, /指摘の番号 7 が、直した指摘にない/);
  assert.match(lines, /崩れている」なのに指摘の番号が空/);
  assert.match(lines, /画面のパス \/c が、直したあとの写真がある画面にない/);
  assert.match(lines, /直した指摘 3 が、どの判定の指摘の番号にもない/);
});

test('コマンドは、合うときは終了コード 0、外れのときは 1 で外れの行と 2 行を出し、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  assert.equal(run(make({ 判定: [ok('/a', [1]), ok('/b', [3])] })).status, 0);
  const bad = run(make({ 判定: [ok('/a', [1])] }));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /画面 \/b の判定がない/);
  assert.match(bad.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  const shape = run(make({ 判定: [{ 画面のパス: '/a', 比べた所: 'x', 判定: '良い', 理由: 'y', 指摘の番号: [1] }] }));
  assert.equal(shape.status, 1);
  assert.equal(run().status, 2);
});

test('前と後の写真が同じ画面の「崩れている」だけを「決まらない」に置き換える', () => {
  const judgement = { 判定: [ok('/a', [1], '崩れている'), ok('/b', [3], '崩れている')] };
  const settled = settleSame(judgement, LIST, (s) => s.画面のパス === '/a');
  assert.deepEqual(settled.判定.map((j) => j.判定), ['決まらない', '崩れている']);
  assert.equal(settled.判定[0].理由, '直す前と直したあとの写真が同じで、直しが画面に出ていない');
  assert.equal(settleSame(judgement, LIST, () => false), null);
  assert.equal(settleSame({ 判定: [ok('/a', [1])] }, LIST, () => true), null);
});

test('コマンドは、写真のバイトが同じ画面の判定を書き直し、読めない写真は同じでないとする', { skip: AJV_SKIP }, () => {
  const list = { 画面: [{ 画面のパス: '/a', 前の写真: '前-1.png', 後の写真: '後-1.png' }, { 画面のパス: '/b', 前の写真: '前-2.png', 後の写真: '後-2.png' }] };
  const t = make({ 判定: [ok('/a', [1], '崩れている'), ok('/b', [3], '崩れている')] }, list);
  for (const f of ['前-1.png', '後-1.png']) fs.writeFileSync(path.join(t, f), 'same');
  const r = run(t);
  assert.equal(r.status, 0, r.stderr);
  const saved = JSON.parse(fs.readFileSync(path.join(t, '写真の判定.json'), 'utf8'));
  assert.deepEqual(saved.判定.map((j) => j.判定), ['決まらない', '崩れている']);
});
