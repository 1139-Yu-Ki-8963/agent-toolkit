#!/usr/bin/env node
// 目的: make-decisions.mjs が、聞いた組ごとの答えの文を 1 字も変えずに組の順に 1 つにまとめ、聞き直した組の答えの値を使い、前の答えの値は使わず、前の回の決定を入れ、その組で聞いた仮のうち番号の行がない仮を今は決めない仮にし、番号の行も「すべて今は決めない」の行もない答えの文で終了コード 5 で止まるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある

import '../../../共通/scripts/tests/テストの準備.js';
import { argv } from './呼び方.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'make-decisions.mjs');
const root = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'make-decisions-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));

let seq = 0;
// groups を渡さないときは、材料を番号の順に 10 件ずつの組にして、聞いた組の一覧に書く(materials が 0 件のときは、聞いた組の一覧を書かない)
function setup({ materials = [1, 2, 3], carried = [], groups = null } = {}) {
  const tmp = join(root, `t${seq++}`);
  spawnSync('node', ['-e', `require('fs').mkdirSync(process.argv[1])`, tmp]);
  writeFileSync(join(tmp, '仮ごとの材料の一覧.json'), JSON.stringify({
    '版': '1',
    '材料': materials.map((n) => ({ '仮の番号': n, 'テストベースのどこが読めなかったか': `読めない ${n}`, '仮に決めた中身': `仮 ${n}`, '確かめる相手': '作成者', '指摘': '', '使うテストケースの ID': ['TC-001'], '値が入る文': `TC-001 の 準備「仮-${n} を使う」` })),
  }));
  writeFileSync(join(tmp, '使える決定の一覧.json'), JSON.stringify({ '版': '1', '使える決定': carried, '使えなかった': [] }));
  // 聞く組は仮の番号の小さい順に 10 件ずつ作られるので、テストの組も同じ順で作るため。
  const sorted = materials.slice().sort((a, b) => a - b);
  const chunks = groups ?? Array.from({ length: Math.ceil(sorted.length / 10) }, (_, i) => sorted.slice(i * 10, i * 10 + 10));
  if (chunks.length > 0) writeFileSync(join(tmp, '聞いた組の一覧.json'), JSON.stringify({ '版': '1', '聞いた組': chunks.map((g, i) => ({ '組の番号': i + 1, '仮の番号': g })) }));
  return tmp;
}
// answer は、答えの文 1 つか、組の順の答えの文の配列(組 k の答えの文は 使う人の答えの文-k.txt)か、null(答えの文のファイルを書かない)
function run(tmp, who, answer, ...extra) {
  const texts = answer === null ? [] : [].concat(answer);
  texts.forEach((t, i) => writeFileSync(join(tmp, `使う人の答えの文-${i + 1}.txt`), t));
  return spawnSync('node', argv(dirname(script), 'make-decisions.mjs', [tmp, who, ...extra]), { encoding: 'utf8' });
}
const out = (tmp) => JSON.parse(readFileSync(join(tmp, '決めた値の一覧.json'), 'utf8'));

test('答えの文: 仮-n と n の形、値の中の文字は変えず、前後の空白と全角空白だけ削る', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  const r = run(tmp, '佐藤', '仮-1:　 200 件  \n2:  a  b：c \n仮-3: 今は決めない\n', '--日', '2026-01-02');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { '決めた件数': 2, '今は決めない件数': 1, '前の回の決定の件数': 0 });
  const o = out(tmp);
  assert.equal(o['決めた値'][0]['決めた値'], '200 件');
  assert.equal(o['決めた値'][1]['決めた値'], 'a  b：c');
  assert.equal(o['決めた値'][0]['決めた人'], '佐藤');
  assert.equal(o['決めた値'][0]['決めた日'], '2026-01-02');
  assert.equal(o['決めた値'][0]['由来'], '今回の答え');
  assert.deepEqual(o['今は決めない'], [3]);
});

test('すべて今は決めない', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  const r = run(tmp, '佐藤', 'すべて今は決めない\n');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out(tmp)['今は決めない'], [1, 2, 3]);
  assert.deepEqual(out(tmp)['決めた値'], []);
});

test('決めた人: 行が引数より優先し、引数が名乗りなしならその語', { skip: AJV_SKIP }, () => {
  let tmp = setup({ materials: [1] });
  assert.equal(run(tmp, '佐藤', '決めた人: 鈴木\n1: x\n').status, 0);
  assert.equal(out(tmp)['決めた値'][0]['決めた人'], '鈴木');
  tmp = setup({ materials: [1] });
  assert.equal(run(tmp, '名乗りなし', '1: x\n').status, 0);
  assert.equal(out(tmp)['決めた値'][0]['決めた人'], '名乗りなし');
});

test('答えの文に番号の行がない仮は、今は決めない仮になる(終了コード 0)', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  const r = run(tmp, '佐藤', '仮-1: a\n仮-2: b\n');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { '決めた件数': 2, '今は決めない件数': 1, '前の回の決定の件数': 0 });
  assert.deepEqual(out(tmp)['今は決めない'], [3]);
  assert.deepEqual(out(tmp)['決めた値'].map((v) => v['仮の番号']), [1, 2]);
});

test('仮の番号の行も「すべて今は決めない」の行もない答えの文は終了コード 5', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  for (const text of ['', '決めた人: 鈴木\n', 'よく分からない\n', '仮-1:\n']) {
    const r = run(tmp, '佐藤', text);
    assert.equal(r.status, 5, JSON.stringify(text));
    assert.match(r.stderr, /理由: /);
    assert.match(r.stderr, /ユーザーが次にすること: /);
  }
  assert.throws(() => readFileSync(join(tmp, '決めた値の一覧.json'), 'utf8'), '書かない');
});

test('組ごとの 2 つ以上の答えの文を 1 つの決めた値の一覧にまとめ、同じ仮は後ろのファイルの行の値を使い、前のファイルの行の値は使わない', { skip: AJV_SKIP }, () => {
  const nums = Array.from({ length: 12 }, (_, i) => i + 1);
  const tmp = setup({ materials: nums });
  const r = run(tmp, '佐藤', ['決めた人: 鈴木\n仮-1: 一\n仮-2: 今は決めない\n仮-10: 十\n', '仮-11: 十一\n仮-2: 二\n'], '--日', '2026-01-02');
  assert.equal(r.status, 0, r.stderr);
  const o = out(tmp);
  assert.deepEqual(o['決めた値'].map((v) => [v['仮の番号'], v['決めた値']]), [[1, '一'], [2, '二'], [10, '十'], [11, '十一']]);
  assert.ok(o['決めた値'].every((v) => v['決めた人'] === '鈴木'));
  assert.deepEqual(o['今は決めない'], [3, 4, 5, 6, 7, 8, 9, 12], '番号の行がない仮は今は決めない');
  // 2 つ目の答えの文に「すべて今は決めない」だけがある組も、通り、その組で聞いた仮は今は決めない仮になる
  assert.equal(run(tmp, '佐藤', ['仮-1: 一\n', 'すべて今は決めない\n']).status, 0);
  assert.deepEqual(out(tmp)['今は決めない'], [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  // どれかの答えの文に番号の行も「すべて今は決めない」の行もなければ、5
  assert.equal(run(tmp, '佐藤', ['仮-1: 一\n', '決めた人: 鈴木\n']).status, 5);
  // どれかの答えの文に、材料にない番号があれば、5
  assert.equal(run(tmp, '佐藤', ['仮-1: 一\n', '仮-99: x\n']).status, 5);
});

test('聞き直し: 後ろの組の答えの値を使い、前の答えの値は使わず、聞き直した仮が「すべて今は決めない」や番号の行なしなら、前の値は残らず今は決めない仮になる', { skip: AJV_SKIP }, () => {
  // 組 1 で仮 1 から 3 を聞き、組 2 で仮 2 だけを聞き直した
  const tmp = setup({ groups: [[1, 2, 3], [2]] });
  let r = run(tmp, '佐藤', ['仮-1: 一\n仮-2: 二\n仮-3: 三\n', 'すべて今は決めない\n']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out(tmp)['決めた値'].map((v) => [v['仮の番号'], v['決めた値']]), [[1, '一'], [3, '三']]);
  assert.deepEqual(out(tmp)['今は決めない'], [2]);
  // 聞き直した仮の番号の行が別の仮だけ(仮 2 の行がない)でも、仮 2 は今は決めない仮になる
  r = run(tmp, '佐藤', ['仮-1: 一\n仮-2: 二\n仮-3: 三\n', '仮-3: 三の直し\n']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out(tmp)['決めた値'].map((v) => [v['仮の番号'], v['決めた値']]), [[1, '一'], [3, '三の直し']]);
  assert.deepEqual(out(tmp)['今は決めない'], [2]);
  // 聞き直した仮に値を書けば、前の値を置き換える
  r = run(tmp, '佐藤', ['仮-1: 一\n仮-2: 今は決めない\n仮-3: 三\n', '仮-2: 二の直し\n']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out(tmp)['決めた値'].map((v) => [v['仮の番号'], v['決めた値']]), [[1, '一'], [2, '二の直し'], [3, '三']]);
  assert.deepEqual(out(tmp)['今は決めない'], []);
});

test('聞いた組の一覧がない(聞く仮があるのに)、組の答えの文のファイルがない、は終了コード 5', { skip: AJV_SKIP }, () => {
  const tmp = setup({ groups: [] });
  assert.equal(run(tmp, '佐藤', null).status, 5);
  const t2 = setup();
  assert.equal(run(t2, '佐藤', null).status, 5, '答えの文のファイルがない');
});

test('材料にない番号は終了コード 5', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  assert.equal(run(tmp, '佐藤', '1: a\n2: b\n3: c\n9: d\n').status, 5);
});

test('前の回の決定が由来「前の回の決定」で入る(決めた人と日は記録のまま)', { skip: AJV_SKIP }, () => {
  const tmp = setup({ materials: [2], carried: [{ '仮の番号': 1, '決めた値': '前の値', '決めた人': '前の人', '決めた日': '2025-12-31' }] });
  const r = run(tmp, '佐藤', '2: 新しい値\n', '--日', '2026-01-02');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { '決めた件数': 1, '今は決めない件数': 0, '前の回の決定の件数': 1 });
  const v = out(tmp)['決めた値'];
  assert.deepEqual(v.map((x) => x['仮の番号']), [1, 2]);
  assert.deepEqual(v[0], { '仮の番号': 1, '決めた値': '前の値', '決めた人': '前の人', '決めた日': '2025-12-31', '由来': '前の回の決定' });
});

test('聞く仮が 0 件のときは答えの文のファイルを渡さなくてよく、聞く仮があるのに渡さないと 5', { skip: AJV_SKIP }, () => {
  const tmp = setup({ materials: [], carried: [{ '仮の番号': 4, '決めた値': 'v', '決めた人': 'p', '決めた日': '2025-01-01' }] });
  const r = run(tmp, '佐藤', null);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['前の回の決定の件数'], 1);
  const t2 = setup();
  assert.equal(run(t2, '佐藤', null).status, 5);
});

test('位置引数が多いと終了コード 2(答えの文のパスは渡さない)', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  assert.equal(spawnSync('node', argv(dirname(script), 'make-decisions.mjs', [tmp, '佐藤', join(tmp, '使う人の答えの文-1.txt')]), { encoding: 'utf8' }).status, 2);
});

test('形に外れる使える決定の一覧(中間の JSON)を読む直前に、終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  writeFileSync(join(tmp, '使える決定の一覧.json'), JSON.stringify({ '版': '1', '使える決定': [{ '仮の番号': 1 }], '使えなかった': [] }));
  const r = run(tmp, '佐藤', '仮-1: a\n');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
});

test('引数の誤りは終了コード 2', { skip: AJV_SKIP }, () => {
  assert.equal(spawnSync('node', argv(dirname(script), 'make-decisions.mjs', []), { encoding: 'utf8' }).status, 2);
  const tmp = setup();
  assert.equal(run(tmp, '佐藤', '1: a\n', '--日', '2026/1/2').status, 2);
});

test('書く一覧が形に外れるとき(前の回の決定の値が空)は、書かずに終了コード 1', { skip: AJV_SKIP }, () => {
  const tmp = setup({ materials: [1], carried: [{ '仮の番号': 2, '決めた値': '', '決めた人': '甲', '決めた日': '2026-01-01' }] });
  const r = run(tmp, '佐藤', '仮-1: 値\n', '--日', '2026-01-02');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
  assert.throws(() => readFileSync(join(tmp, '決めた値の一覧.json'), 'utf8'));
});
