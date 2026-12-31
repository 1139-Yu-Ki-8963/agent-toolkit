#!/usr/bin/env node
// 目的: 決まり/部品の候補.sql が、ユーザーの答えの文から候補の番号を読み(「1 件も入れない」の 1 を番号にしない)、承認を追記だけで書き、候補ごとに、中身のハッシュが今の候補と合う最後の答えを使い、中身が変わった候補だけを聞き直し、候補を 10 件ずつの組に分けた質問の文を作ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 決まり/部品の候補.sql、部品の候補の補助.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { approve, candidateId, choose, contentHash, judge } from './部品の候補の補助.mjs';
import { collect } from '../collect-inventory.mjs';
import { writeInventory } from '../../../共通/scripts/inventory-file.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const SELECTION_NAME = '部品の候補の選択.json';
const cand = (n) => {
  const c = { 番号: n, 名前: `div.c${n}`, ファイル: 'a.js', 行: n, 引用: `x${n}`, 部品と見た理由: '理由' };
  return { 識別: candidateId(c), ...c };
};
// 候補の引用がある、プロジェクトのファイル。
const project = path.join(tmp, 'project');
fs.mkdirSync(project);
fs.writeFileSync(path.join(project, 'a.html'), '<p>a</p>\n');
fs.writeFileSync(path.join(project, 'a.js'), Array.from({ length: 30 }, (_, i) => `x${i + 1} 別の引用\n`).join(''));
const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1);
// 候補が count 件の一覧と、結果のフォルダを作る
const setup = (name) => {
  const dir = path.join(tmp, name);
  const results = path.join(dir, 'r');
  fs.mkdirSync(results, { recursive: true });
  writeInventory(path.join(results, '画面の見た目の現状調査結果.json'), collect(project, '2026-01-15T09:00'));
  const list = path.join(dir, '確かめた部品の候補.json');
  return { results, list, write: (count, change = (c) => c) => fs.writeFileSync(list, JSON.stringify({ 候補: upTo(count).map((n) => change(cand(n))), 外した候補: [] })), saved: () => JSON.parse(fs.readFileSync(path.join(results, SELECTION_NAME), 'utf8')).承認 };
};
// 答えの文を、番号が allowed の候補の組への答えとして読む。読めないときは null
let answered;
const read = (answers, list) => {
  answered ??= setup('答えの文');
  fs.writeFileSync(answered.list, JSON.stringify({ 候補: list, 外した候補: [] }));
  const dir = path.dirname(answered.list);
  for (const x of fs.readdirSync(dir)) if (x.startsWith('候補への答え-')) fs.rmSync(path.join(dir, x));
  for (const [g, text] of Object.entries(answers)) fs.writeFileSync(path.join(dir, `候補への答え-${g}.txt`), text);
  const r = judge('決まり/部品の候補.sql', { 動作: '選択', 確かめた: answered.list, 結果: answered.results });
  assert.deepEqual(r.問題, []);
  return r.出す物;
};
const parseAnswer = (text, allowed) => JSON.parse(read({ 1: text }, allowed.map(cand)).表示[0]).入れる候補の番号 ?? null;

test('答えの文から番号を読む。入れない、すべて、番号の順に見る', { skip: AJV_SKIP }, () => {
  assert.deepEqual(parseAnswer('1 件も入れない', upTo(5)), []);
  assert.deepEqual(parseAnswer('すべての候補を入れる', upTo(3)), [1, 2, 3]);
  assert.deepEqual(parseAnswer('1,3', upTo(5)), [1, 3]);
  assert.deepEqual(parseAnswer('３、１、1', upTo(5)), [1, 3]);
  assert.deepEqual(parseAnswer('10件目と2', upTo(10)), [2, 10]);
  assert.equal(parseAnswer('一部だけ入れる', upTo(5)), null);
  assert.equal(parseAnswer('7', upTo(5)), null);
  assert.equal(parseAnswer('0', upTo(5)), null);
  assert.deepEqual(parseAnswer('0 件', upTo(5)), []);
});

test('別の候補に読み違える答え(除く番号、範囲、番号付きの「入れない」)は、読めない答えにする', { skip: AJV_SKIP }, () => {
  for (const bad of ['3 以外すべて', '2 を除いて全部', '1-3', '1〜3', '１～３', '3 は入れない']) assert.equal(parseAnswer(bad, upTo(5)), null, bad);
});

test('組にない番号は読めない答えにし、「すべて」は、その組の候補だけにする。番号が続かない組でも同じ', { skip: AJV_SKIP }, () => {
  assert.deepEqual(parseAnswer('11,12', [11, 12]), [11, 12]);
  assert.equal(parseAnswer('3', [11, 12]), null);
  assert.deepEqual(parseAnswer('すべて', [2, 5]), [2, 5]);
  assert.equal(parseAnswer('3', [2, 5]), null);
});

test('中身のハッシュは、番号が変わっても同じで、ユーザーが見た名前、場所、引用、理由のどれかが変わると変わる', { skip: AJV_SKIP }, () => {
  const hash = (c) => read({ 1: 'すべて' }, [c]).書く[0].json.承認[0].候補への答え[0].中身のハッシュ;
  const c = { ...cand(1), 引用: '別の引用' };
  // 計算した値でなく、SHA-256 の 16 進数の長さと文字だけを見る
  assert.match(hash(c), /^[0-9a-f]{64}$/);
  assert.equal(hash({ ...c, 番号: 9 }), hash(c));
  fs.copyFileSync(path.join(project, 'a.js'), path.join(project, 'b.js'));
  for (const [k, v] of Object.entries({ 名前: 'p', ファイル: 'b.js', 行: 2, 引用: '別の引', 部品と見た理由: '別' })) assert.notEqual(hash({ ...c, [k]: v }), hash(c), k);
});

test('承認は追記だけで残し、候補ごとに最後の答えを使う', { skip: AJV_SKIP }, () => {
  const s = setup('b');
  s.write(4);
  approve(s.results, s.list, ['1']);
  approve(s.results, s.list, ['2,4'], '2026-01-16');
  const [a, b, ...rest] = s.saved();
  assert.equal(rest.length, 0);
  assert.deepEqual(a.候補への答え.map((x) => x.答え), ['入れる', '入れない', '入れない', '入れない']);
  assert.deepEqual(a.候補への答え[0], { 識別: cand(1).識別, 名前: 'div.c1', 中身のハッシュ: contentHash(cand(1)), 答え: '入れる' });
  assert.deepEqual([a, b].map((x) => [x.番号, x.承認した日]), [['A001', '2026-01-15'], ['A002', '2026-01-16']]);
  // 識別と番号は中身から計算されるので、値でなく、形のファイルが決めた形だけを見る
  assert.match(a.識別, /^a-[0-9a-f]{16}$/);
  assert.equal(JSON.parse(choose('入れる', s.list, s.results).stdout).入れた候補の件数, 2);
});

test('2 件だけ中身が変わると、その 2 件だけを聞き直し、ほかの候補の答えはそのまま使う', { skip: AJV_SKIP }, () => {
  const s = setup('c');
  s.write(12);
  approve(s.results, s.list, ['1,3,7', '1 件も入れない']);
  s.write(12, (c) => {
    if (c.番号 === 3) return { ...c, 部品と見た理由: '別の理由' };
    if (c.番号 !== 9) return c;
    const changed = { ...c, 引用: '別の引用' };
    return { ...changed, 識別: candidateId(changed) };
  });
  const again = choose('入れる', s.list, s.results);
  assert.equal(again.status, 1);
  const out = JSON.parse(again.stdout);
  assert.deepEqual(out.聞く候補の番号, [3, 9]);
  // 質問の文の中の候補だけを数えるので、行の頭の「候補 <番号>」を全部の行から取り出す
  assert.deepEqual(out.質問の文の一覧[0].質問の文.match(/^候補 \d+/gm), ['候補 3', '候補 9']);
  fs.writeFileSync(out.質問の文の一覧[0].答えの文のパス, '9');
  assert.deepEqual(JSON.parse(choose('選択', s.list, s.results).stdout), { 入れる候補の番号: [9] });
  assert.deepEqual(s.saved().at(-1).候補への答え.map((x) => x.名前), ['div.c3', 'div.c9']);
  assert.equal(JSON.parse(choose('入れる', s.list, s.results).stdout).入れた候補の件数, 3, '1 と 7 は前の答え、9 は新しい答え');
});

test('選択のファイルがないときは、すべての候補を聞く分にする。形に合わないときは、終了コード 2 の理由で止まり、今のファイルを書き換えない', { skip: AJV_SKIP }, () => {
  const s = setup('d');
  s.write(2);
  assert.deepEqual(JSON.parse(choose('入れる', s.list, s.results).stdout).聞く候補の番号, [1, 2]);
  const file = path.join(s.results, SELECTION_NAME);
  const before = JSON.stringify({ 承認: [{ 一覧の版: 'x' }] });
  fs.writeFileSync(file, before);
  fs.writeFileSync(path.join(path.dirname(s.list), '候補への答え-1.txt'), '1');
  for (const action of ['入れる', '選択']) {
    const r = choose(action, s.list, s.results);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /形のファイルに合わない/);
  }
  assert.equal(fs.readFileSync(file, 'utf8'), before, '形に合わない今のファイルは、書き換えない');
});

test('23 件の候補を、1 から 10、11 から 20、21 から 23 の 3 組の質問の文に分け、答えのファイルがない組だけを読めない組にする', { skip: AJV_SKIP }, () => {
  const ask = (n, answers) => JSON.parse(read(answers, upTo(n).map(cand)).表示[0]);
  const q = ask(23, {}).質問の文の一覧;
  // 質問の文には答え方の行もあるので、候補の行だけを数える
  assert.deepEqual(q.map((x) => [x.組, x.質問の文.split('\n').filter((l) => /^候補 \d+: /.test(l)).length]), [[1, 10], [2, 10], [3, 3]]);
  assert.deepEqual(q.map((x) => x.質問の文.includes(`候補の場所と引用を見る HTML: ${path.join(answered.results, '部品の候補の選択.html')}`)), [true, false, false]);
  assert.ok(!ask(10, {}).質問の文の一覧[0].質問の文.includes('HTML'), '10 件までは HTML を書かない');
  assert.match(q[1].質問の文, /全 23 件のうち、11 から 20/);
  // 候補の行の全体が決めた形かを見るので、行の頭から終わりまでを合わせる
  assert.match(q[2].質問の文, /^候補 21: div\.c21\(a\.js:21\)。部品と見た理由: 理由$/m);
  assert.deepEqual(ask(23, { 1: '1,10', 3: 'すべて' }).質問の文の一覧.map((x) => x.組), [2]);
  assert.deepEqual(ask(23, { 1: '1,10', 2: '1 件も入れない', 3: 'すべて' }), { 入れる候補の番号: [1, 10, 21, 22, 23] });
});

test('確かめた部品の候補.json がないか、形に合わないか、引用がプロジェクトのファイルのその行にないときは、終了コード 2 の理由で止まる', { skip: AJV_SKIP }, () => {
  const s = setup('e');
  assert.equal(choose('入れる', s.list, s.results).status, 2);
  fs.writeFileSync(s.list, JSON.stringify({ 候補: [{ 番号: 0 }] }));
  assert.equal(choose('入れる', s.list, s.results).status, 2);
  s.write(2, (c) => (c.番号 === 2 ? { ...c, 行: 5 } : c));
  const r = choose('入れる', s.list, s.results);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /\/候補\/1\/引用/);
});

test('結果のフォルダに画面の見た目の現状調査結果.json がないときは、終了コード 2 と次にすることで止まる', { skip: AJV_SKIP }, () => {
  const s = setup('f');
  s.write(1);
  const r = choose('選択', s.list, path.join(tmp, 'ない'));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
});

test('聞く候補が 4 件までは終了コード 1、5 件からは終了コード 5 とする', { skip: AJV_SKIP }, () => {
  assert.deepEqual([1, 4, 5, 12].map((n) => read({ 1: '?' }, upTo(n).map(cand)).後で中止.終了), [1, 1, 5, 5]);
});
