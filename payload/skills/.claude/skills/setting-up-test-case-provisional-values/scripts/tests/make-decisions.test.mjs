#!/usr/bin/env node
// 目的: make-decisions.mjs が、答えの文と保存した JSON を 1 字も変えずに読み、前の回の決定を入れ、答えが足りないときに終了コード 5 で止まるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある

import { test } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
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
function setup({ materials = [1, 2, 3], carried = [] } = {}) {
  const tmp = join(root, `t${seq++}`);
  spawnSync('node', ['-e', `require('fs').mkdirSync(process.argv[1])`, tmp]);
  writeFileSync(join(tmp, '仮ごとの材料の一覧.json'), JSON.stringify({
    '版': '1',
    '材料': materials.map((n) => ({ '仮の番号': n, 'テストベースのどこが読めなかったか': `読めない ${n}`, '仮に決めた中身': `仮 ${n}`, '確かめる相手': '作成者', '使うテストケースの ID': ['TC-001'] })),
  }));
  writeFileSync(join(tmp, '使える決定の一覧.json'), JSON.stringify({ '版': '1', '使える決定': carried, '使えなかった': [] }));
  return tmp;
}
function run(tmp, who, answer, ...extra) {
  const p = join(tmp, 'answer.txt');
  if (answer !== null) writeFileSync(p, answer);
  return spawnSync('node', [script, tmp, who, answer === null ? 'なし' : p, ...extra], { encoding: 'utf8' });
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

test('全仮に答えがないときは終了コード 5', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  const r = run(tmp, '佐藤', '仮-1: a\n仮-2: b\n');
  assert.equal(r.status, 5);
  assert.match(r.stderr, /理由: /);
  assert.match(r.stderr, /ユーザーが次にすること: /);
});

test('材料にない番号は終了コード 5', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  assert.equal(run(tmp, '佐藤', '1: a\n2: b\n3: c\n9: d\n').status, 5);
});

test('答えのファイルが読めないときは終了コード 5', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  const r = spawnSync('node', [script, tmp, '佐藤', join(tmp, 'ない.txt')], { encoding: 'utf8' });
  assert.equal(r.status, 5);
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

test('聞く仮が 0 件のときは答えのパスに「なし」を渡せる', { skip: AJV_SKIP }, () => {
  const tmp = setup({ materials: [], carried: [{ '仮の番号': 4, '決めた値': 'v', '決めた人': 'p', '決めた日': '2025-01-01' }] });
  const r = run(tmp, '佐藤', null);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)['前の回の決定の件数'], 1);
  // 聞く仮があるのに「なし」は 5
  const t2 = setup();
  assert.equal(run(t2, '佐藤', null).status, 5);
});

test('保存した JSON の読み方', { skip: AJV_SKIP }, () => {
  const tmp = setup();
  const p = join(tmp, '決めた値の一覧.json');
  writeFileSync(p, JSON.stringify({ '版': '1', '決めた値': [{ '仮の番号': 1, '決めた値': '　甲 乙　' }, { '仮の番号': 2, '決めた値': 'x' }], '今は決めない': [3], '決めた人': '山田' }));
  const r = spawnSync('node', [script, tmp, '佐藤', p, '--日', '2026-02-03'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const o = out(tmp);
  assert.equal(o['決めた値'][0]['決めた値'], '甲 乙');
  assert.equal(o['決めた値'][0]['決めた人'], '山田');
  assert.deepEqual(o['今は決めない'], [3]);
  // 全仮に答えがない JSON は 5
  writeFileSync(p, JSON.stringify({ '版': '1', '決めた値': [{ '仮の番号': 1, '決めた値': 'a' }], '今は決めない': [], '決めた人': '' }));
  assert.equal(spawnSync('node', [script, tmp, '佐藤', p], { encoding: 'utf8' }).status, 5);
  // 材料にない番号は 5
  writeFileSync(p, JSON.stringify({ '版': '1', '決めた値': [{ '仮の番号': 7, '決めた値': 'a' }], '今は決めない': [1, 2, 3], '決めた人': '' }));
  assert.equal(spawnSync('node', [script, tmp, '佐藤', p], { encoding: 'utf8' }).status, 5);
  // 決めた人が空なら引数
  writeFileSync(p, JSON.stringify({ '版': '1', '決めた値': [], '今は決めない': [1, 2, 3], '決めた人': '' }));
  assert.equal(spawnSync('node', [script, tmp, '佐藤', p], { encoding: 'utf8' }).status, 0);
});

test('引数の誤りは終了コード 2', { skip: AJV_SKIP }, () => {
  assert.equal(spawnSync('node', [script], { encoding: 'utf8' }).status, 2);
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
