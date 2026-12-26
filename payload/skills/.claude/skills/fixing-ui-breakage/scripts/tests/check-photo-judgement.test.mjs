#!/usr/bin/env node
// 目的: check-photo-judgement.mjs が、写真の判定.json を、形、画面と幅の組ごとに 1 件の判定、直した指摘の番号が判定に入ること、判定「崩れている」が指摘の番号を持つことで確かめ、外れで終了コード 1、呼び出しの誤りで 2 になることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-photo-judgement.mjs と、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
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
import { fixedNumbers, problems, settleByRecord } from '../check-photo-judgement.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-photo-judgement.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-photo-judgement-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const planFile = (name, status, numbers) => ({ path: `/p/${name}`, file: name, guessed: false, status, edits: 'x', fixes: numbers.map((number) => ({ number, line: 1, change: '変えた' })) });
const PLAN = { folder: '/r', project: '/p', files: [planFile('a.css', '書く', [1, 3]), planFile('b.css', '変更なし', [9])], unresolved: [] };
const shot = (screen, 幅 = 1280, more = {}) => ({ 画面のパス: screen, 幅, 利用者: 'staff', 前の写真: `/ev/前の写真/${幅}.png`, 後の写真: `/ev/後-1/後の写真/${幅}.png`, 画面の結果: '変わった', 幅の結果: '変わった', 比べられない理由: null, ...more });
const photoList = (画面, more = {}) => ({ 確かめる: true, 理由: null, 画面のパス: [...new Set(画面.map((s) => s.画面のパス))], 反映の方法: null, 証跡のフォルダ: '/ev', 画面, 開けなかった画面: [], 直したあとに開けなかった画面: [], 反映されていない疑い: false, 後を頼んだ回数: 1, 頼む前の後の番号: 0, 写真で確かめない番号: [], 元に戻した番号: [], 元に戻したファイル: [], レポート: '/ev/後-1/作業の前後のレポート.html', 戻したあとの記録: null, ...more });
const LIST = photoList([shot('/a'), shot('/b')]);
const ok = (path0, numbers, kind = '直したあとの見た目のとおり') => ({ 画面のパス: path0, 幅: 1280, 比べた所: '見出し', 判定: kind, 理由: '写真で見た事実', 指摘の番号: numbers });
const make = (judgement, list = LIST, draft = PLAN) => {
  const t = fs.mkdtempSync(path.join(base, 'c-'));
  fs.writeFileSync(path.join(t, '写真の判定.json'), JSON.stringify(judgement));
  fs.writeFileSync(path.join(t, '写真の一覧.json'), JSON.stringify(list));
  fs.writeFileSync(path.join(t, '直しの案.json'), JSON.stringify(draft));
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
  // 判定のない画面のパスが出ることを見る
  assert.match(lines, /画面 \/b\(幅 1280\) の判定がない/);
  // 判定が重なる画面のパスと件数が出ることを見る
  assert.match(lines, /画面 \/a\(幅 1280\) の判定が 2 件ある/);
  // 直していない番号が出ることを見る
  assert.match(lines, /指摘の番号 7 が、直した指摘にない/);
  // 番号のない「崩れている」が出ることを見る
  assert.match(lines, /崩れている」なのに指摘の番号が空/);
  // 写真のない画面のパスが出ることを見る
  assert.match(lines, /画面のパス \/c\(幅 1280\) が、直したあとの写真がある画面と幅の組にない/);
  // どの判定にもない直した番号が出ることを見る
  assert.match(lines, /直した指摘 3 が、どの判定の指摘の番号にもない/);
});

test('コマンドは、合うときは終了コード 0、外れのときは 1 で外れの行と 2 行を出し、引数の誤りは 2', { skip: AJV_SKIP }, () => {
  assert.equal(run(make({ 判定: [ok('/a', [1]), ok('/b', [3])] })).status, 0);
  const bad = run(make({ 判定: [ok('/a', [1])] }));
  assert.equal(bad.status, 1);
  // コマンドの標準エラーにも、同じ外れの行が出ることを見る
  assert.match(bad.stderr, /画面 \/b\(幅 1280\) の判定がない/);
  // 止まるときの 2 行が、理由、次にすることの順に続くことを見る
  assert.match(bad.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
  const shape = run(make({ 判定: [{ 画面のパス: '/a', 幅: 1280, 比べた所: 'x', 判定: '良い', 理由: 'y', 指摘の番号: [1] }] }));
  assert.equal(shape.status, 1);
  // 形の外れの行が、欄の場所から始まることを見る
  assert.match(shape.stderr, /^\/判定\/0\/判定: /m);
  // 実行者が書かないファイルの外れは 2
  const list = run(make({ 判定: [ok('/a', [1]), ok('/b', [3])] }, { 画面: [] }));
  assert.equal(list.status, 2);
  // 理由が、形に外れたファイルと、形のファイルの名前を持つことを見る
  assert.match(list.stderr, /^理由: .+写真の一覧\.json の中身が、形のファイル 写真の一覧\.schema\.json に合わない.*\nユーザーが次にすること: .+/m);
  assert.equal(run().status, 2);
});

test('同じ画面でも、幅ごとに 1 件の判定を求める。直す前に開けなかった画面だけに当たる番号は、判定になくてよい', () => {
  const list = photoList([shot('/a', 1280), shot('/a', 375)], { 写真で確かめない番号: [3] });
  assert.deepEqual(problems({ 判定: [ok('/a', [1]), { ...ok('/a', [1]), 幅: 375 }] }, list, PLAN), []);
  assert.deepEqual(problems({ 判定: [ok('/a', [1])] }, list, PLAN).map((l) => l.split('。')[0]), ['画面 /a(幅 375) の判定がない']);
});

test('変わらない画面の「崩れている」、比べられない組、反映されていない疑いの判定を「決まらない」に置き換え、ほかの判定は変えない', () => {
  const kinds = (judgement, list) => settleByRecord(judgement, list)?.判定.map((j) => [j.判定, j.理由]) ?? null;
  const same = photoList([shot('/a', 1280, { 画面の結果: '変わらない', 幅の結果: '変わらない' }), shot('/b')]);
  assert.deepEqual(kinds({ 判定: [ok('/a', [1], '崩れている'), ok('/b', [3], '崩れている')] }, same), [['決まらない', '直す前と直したあとの写真が同じで、直しが画面に出ていない'], ['崩れている', '写真で見た事実']]);
  assert.equal(kinds({ 判定: [ok('/a', [1]), ok('/b', [3])] }, same), null);
  // 1 つの幅だけが変わらないときは、もう 1 つの幅が変わっているので、画面は「変わった」になる
  const half = photoList([shot('/a', 1280, { 幅の結果: '変わらない' }), shot('/b')]);
  assert.equal(kinds({ 判定: [ok('/a', [1], '崩れている'), ok('/b', [3])] }, half), null);
  const unstable = photoList([shot('/a', 1280, { 画面の結果: '比べられない', 幅の結果: '比べられない', 比べられない理由: '2 回の写真が違う' }), shot('/b')]);
  assert.deepEqual(kinds({ 判定: [ok('/a', [1]), ok('/b', [3])] }, unstable), [['決まらない', '2 回の写真が違う'], ['直したあとの見た目のとおり', '写真で見た事実']]);
  assert.deepEqual(kinds({ 判定: [ok('/a', [1]), ok('/b', [3], '崩れている')] }, photoList(LIST.画面, { 反映されていない疑い: true })).map((x) => x[0]), ['決まらない', '決まらない']);
});

test('コマンドは、置き換えた判定を 写真の判定.json に書く', { skip: AJV_SKIP }, () => {
  const t = make({ 判定: [ok('/a', [1], '崩れている'), ok('/b', [3], '崩れている')] }, photoList([shot('/a', 1280, { 画面の結果: '変わらない', 幅の結果: '変わらない' }), shot('/b')]));
  const r = run(t);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t, '写真の判定.json'), 'utf8')).判定.map((j) => j.判定), ['決まらない', '崩れている']);
});
