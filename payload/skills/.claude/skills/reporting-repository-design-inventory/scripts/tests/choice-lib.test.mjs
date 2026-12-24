#!/usr/bin/env node
// 目的: choice-lib.mjs が、ユーザーの答えの文から候補の番号を読み(「1 件も入れない」の 1 を番号にしない)、承認を追記だけで書き、候補ごとに、中身のハッシュが今の候補と合う最後の答えを使い、中身が変わった候補だけを聞き直す分として返し、候補を 10 件ずつの組に分けた質問の文を作ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の choice-lib.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askCode, appendApproval, approvalState, candidateId, contentHash, parseAnswer, projectOf, questionsOf, readAnswers, readChecked, SELECTION_NAME } from '../choice-lib.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const cand = (n) => {
  const c = { 番号: n, 名前: `div.c${n}`, ファイル: 'a.js', 行: n, 引用: `x${n}`, 部品と見た理由: '理由' };
  return { 識別: candidateId(c), ...c };
};
// 候補の引用がある、プロジェクトのファイル。
const project = path.join(tmp, 'project');
fs.mkdirSync(project);
fs.writeFileSync(path.join(project, 'a.js'), Array.from({ length: 30 }, (_, i) => `x${i + 1} 別の引用\n`).join(''));
const upTo = (n, from = 1) => Array.from({ length: n - from + 1 }, (_, i) => from + i);
const write = (name, count, change = (c) => c) => {
  fs.mkdirSync(path.join(tmp, name), { recursive: true });
  const f = path.join(tmp, name, '確かめた部品の候補.json');
  fs.writeFileSync(f, JSON.stringify({ 候補: Array.from({ length: count }, (_, i) => change(cand(i + 1))), 外した候補: [] }, null, 2) + '\n');
  return f;
};

test('答えの文から番号を読む。入れない、すべて、番号の順に見る', () => {
  assert.deepEqual(parseAnswer('1 件も入れない', upTo(5)), []);
  assert.deepEqual(parseAnswer('すべての候補を入れる', upTo(3)), [1, 2, 3]);
  assert.deepEqual(parseAnswer('1,3', upTo(5)), [1, 3]);
  assert.deepEqual(parseAnswer('３、１、1', upTo(5)), [1, 3]);
  assert.deepEqual(parseAnswer('10件目と2', upTo(12)), [2, 10]);
  assert.equal(parseAnswer('一部だけ入れる', upTo(5)), null);
  assert.equal(parseAnswer('7', upTo(5)), null);
  assert.equal(parseAnswer('0', upTo(5)), null);
  assert.equal(parseAnswer('0 件', upTo(5)).length, 0);
});

test('別の候補に読み違える答え(除く番号、範囲、番号付きの「入れない」)は、読めない答えにする', () => {
  for (const bad of ['3 以外すべて', '2 を除いて全部', '1-3', '1〜3', '１～３', '3 は入れない']) assert.equal(parseAnswer(bad, upTo(5)), null, bad);
});

test('組にない番号は読めない答えにし、「すべて」は、その組の候補だけにする。番号が続かない組でも同じ', () => {
  assert.deepEqual(parseAnswer('11,12', [11, 12]), [11, 12]);
  assert.equal(parseAnswer('3', [11, 12]), null);
  assert.deepEqual(parseAnswer('すべて', [2, 5]), [2, 5]);
  assert.equal(parseAnswer('3', [2, 5]), null);
});

test('中身のハッシュは、番号が変わっても同じで、ユーザーが見た名前、場所、引用、理由のどれかが変わると変わる', () => {
  const c = cand(1);
  // 計算した値でなく、SHA-256 の 16 進数の長さと文字だけを見る
  assert.match(contentHash(c), /^[0-9a-f]{64}$/);
  assert.equal(contentHash({ ...c, 番号: 9 }), contentHash(c));
  for (const k of ['名前', 'ファイル', '行', '引用', '部品と見た理由']) assert.notEqual(contentHash({ ...c, [k]: '別' }), contentHash(c), k);
});

test('承認は追記だけで残し、候補ごとに最後の答えを使う', { skip: AJV_SKIP }, () => {
  const f = write('b.json', 4);
  const dir = path.join(tmp, 'r1');
  fs.mkdirSync(dir);
  const checked = readChecked(f, project);
  appendApproval(dir, checked, checked.list, [1], '2026-01-15');
  appendApproval(dir, checked, checked.list, [2, 4], '2026-01-16');
  const data = JSON.parse(fs.readFileSync(path.join(dir, SELECTION_NAME), 'utf8'));
  assert.equal(data.承認.length, 2);
  assert.deepEqual(data.承認[0].候補への答え.map((a) => a.答え), ['入れる', '入れない', '入れない', '入れない']);
  assert.deepEqual(data.承認[0].候補への答え[0], { 識別: cand(1).識別, 名前: 'div.c1', 中身のハッシュ: contentHash(cand(1)), 答え: '入れる' });
  assert.deepEqual(data.承認.map((a) => a.番号), ['A001', 'A002']);
  // 識別と番号は中身から計算されるので、値でなく、形のファイルが決めた形だけを見る
  assert.match(data.承認[0].識別, /^a-[0-9a-f]{16}$/);
  assert.deepEqual(approvalState(dir, checked), { chosen: [2, 4], pending: [] });
});

test('2 件だけ中身が変わると、その 2 件だけを聞き直し、ほかの候補の答えはそのまま使う', { skip: AJV_SKIP }, () => {
  const f = write('c.json', 12);
  const folder = path.join(tmp, 'c');
  fs.mkdirSync(folder);
  const first = readChecked(f, project);
  appendApproval(folder, first, first.list, [1, 3, 7]);
  write('c.json', 12, (c) => {
    if (c.番号 === 3) return { ...c, 部品と見た理由: '別の理由' };
    if (c.番号 !== 9) return c;
    const changed = { ...c, 引用: '別の引用' };
    return { ...changed, 識別: candidateId(changed) };
  });
  const checked = readChecked(f, project);
  const state = approvalState(folder, checked);
  assert.deepEqual([state.chosen, state.pending.map((c) => c.番号)], [[1, 7], [3, 9]]);
  const [q] = questionsOf(state.pending, f, folder, checked.list.length);
  // 質問の文の中の候補だけを数えるので、行の頭の「候補 <番号>」を全部の行から取り出す
  assert.deepEqual(q.質問の文.match(/^候補 \d+/gm), ['候補 3', '候補 9']);
  fs.writeFileSync(q.答えの文のパス, '9');
  const got = readAnswers(checked, folder);
  assert.deepEqual([got.asked.map((c) => c.番号), got.numbers, got.unread], [[3, 9], [9], []]);
  appendApproval(folder, checked, got.asked, got.numbers);
  assert.deepEqual(approvalState(folder, checked), { chosen: [1, 7, 9], pending: [] });
});

test('選択のファイルがないときは、すべての候補を聞く分にする。形に合わないときは、終了コード 2 の理由で止まり、今のファイルを書き換えない', { skip: AJV_SKIP }, () => {
  const f = write('d.json', 2);
  const dir = path.join(tmp, 'r3');
  fs.mkdirSync(dir);
  const checked = readChecked(f, project);
  assert.deepEqual(approvalState(dir, checked).pending.map((c) => c.番号), [1, 2]);
  const file = path.join(dir, SELECTION_NAME);
  fs.writeFileSync(file, JSON.stringify({ 承認: [{ 一覧の版: 'x' }] }));
  assert.throws(() => approvalState(dir, checked), (e) => e.code === 2 && e.reason.includes('形のファイルに合わない'));
  const before = fs.readFileSync(file, 'utf8');
  assert.throws(() => appendApproval(dir, checked, checked.list, [1]), (e) => e.code === 2 && e.reason.includes('形のファイルに合わない'));
  assert.equal(fs.readFileSync(file, 'utf8'), before, '形に合わない今のファイルは、書き換えない');
});

test('確かめた部品の候補.json にない候補の答えは、書かずに終了コード 2 の理由で止まる', { skip: AJV_SKIP }, () => {
  const checked = readChecked(write('e.json', 2), project);
  const dir = path.join(tmp, 'r4');
  fs.mkdirSync(dir);
  assert.throws(() => appendApproval(dir, checked, [cand(9)], [9]), (e) => e.code === 2 && e.reason.includes('識別'));
  assert.equal(fs.existsSync(path.join(dir, SELECTION_NAME)), false);
});

test('候補の識別は、番号と理由が変わっても同じで、場所か引用か名前が変わると変わる', () => {
  const c = cand(1);
  assert.equal(candidateId({ ...c, 番号: 9, 部品と見た理由: '別の理由' }), c.識別);
  for (const k of ['ファイル', '引用', '名前']) assert.notEqual(candidateId({ ...c, [k]: '別' }), c.識別, k);
  assert.notEqual(candidateId({ ...c, 行: 99 }), c.識別);
});

test('23 件の候補を、1 から 10、11 から 20、21 から 23 の 3 組の質問の文に分け、答えのファイルがない組だけを読めない組にする', { skip: AJV_SKIP }, () => {
  const f = write('q.json', 23);
  const checked = readChecked(f, project);
  const q = questionsOf(checked.list, f, tmp);
  // 質問の文には答え方の行もあるので、候補の行だけを数える
  assert.deepEqual(q.map((x) => [x.組, x.質問の文.split('\n').filter((l) => /^候補 \d+: /.test(l)).length]), [[1, 10], [2, 10], [3, 3]]);
  assert.deepEqual(q.map((x) => x.質問の文.includes(`候補の場所と引用を見る HTML: ${path.join(tmp, '部品の候補の選択.html')}`)), [true, false, false]);
  assert.ok(!questionsOf(checked.list.slice(0, 10), f, tmp)[0].質問の文.includes('HTML'), '10 件までは HTML を書かない');
  assert.match(q[1].質問の文, /全 23 件のうち、11 から 20/);
  // 候補の行の全体が決めた形かを見るので、行の頭から終わりまでを合わせる
  assert.match(q[2].質問の文, /^候補 21: div\.c21\(a\.js:21\)。部品と見た理由: 理由$/m);
  fs.writeFileSync(q[0].答えの文のパス, '1,10');
  fs.writeFileSync(q[2].答えの文のパス, 'すべて');
  assert.deepEqual(readAnswers(checked, tmp).unread.map((x) => x.組), [2]);
  fs.writeFileSync(q[1].答えの文のパス, '1 件も入れない');
  const got = readAnswers(checked, tmp);
  assert.deepEqual([got.asked.length, got.numbers, got.unread], [23, [1, 10, 21, 22, 23], []]);
  assert.deepEqual(questionsOf([], f, tmp), []);
});

test('確かめた部品の候補.json が形に合わないときは、終了コード 2 の理由で止まる', { skip: AJV_SKIP }, () => {
  const f = path.join(tmp, 'e-bad.json');
  fs.writeFileSync(f, JSON.stringify({ 候補: [{ 番号: 0 }] }));
  assert.throws(() => readChecked(f, project), (e) => e.code === 2);
  assert.throws(() => readChecked(path.join(tmp, 'ない.json'), project), (e) => e.code === 2);
});

test('候補の引用が、プロジェクトのファイルのその行にないときは、終了コード 2 の理由で止まる', { skip: AJV_SKIP }, () => {
  const f = write('lost.json', 2, (c) => (c.番号 === 2 ? { ...c, 行: 5 } : c));
  assert.throws(() => readChecked(f, project), (e) => e.code === 2 && /\/候補\/1\/引用/.test(e.reason));
});

test('結果のフォルダに画面の見た目の現状調査結果.json がないときは、プロジェクトのフォルダを読まずに、終了コード 2 の理由で止まる', { skip: AJV_SKIP }, () => {
  assert.throws(() => projectOf(path.join(tmp, 'ない')), (e) => e.code === 2 && e.next.length > 0);
});

test('聞く候補が 4 件までは終了コード 1、5 件からは終了コード 5 とする', () => {
  assert.deepEqual([1, 4, 5, 12].map((n) => askCode(Array(n).fill({}))), [1, 1, 5, 5]);
});
