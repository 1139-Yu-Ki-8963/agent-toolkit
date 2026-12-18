#!/usr/bin/env node
// 目的: show-result.mjs が、見出しと 7 行を出し、前の回の決定を今回の件数と別に数え、前提条件の仮は決まったが文に決めていない仮が残るテストケースを挙げ、変更なしのときに新しい版のパスへ「(変更なし)」を添えることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の show-result.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const bin = (n) => path.join(here, '..', n);
const run = (n, ...a) => spawnSync(process.execPath, [bin(n), ...a], { encoding: 'utf8' });
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-result-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (rel, text) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };

const slot = (n) => ({ '仮の番号': n });
const tc = (id, pre, prep, steps) => ({ 'ID': id, '前提条件': { '実施する利用者': { '役割': 'x', ...slot([]) }, '開始する画面': { '名前': 'x', 'URL': '', ...slot(pre) }, '事前のデータ': { '内容': 'x', ...slot([]) } }, '準備': prep, '手順': steps });
const list = (extra = {}) => ({
  '版': '1',
  '決めた値': [
    { '仮の番号': 1, '決めた値': 'a', '決めた人': 'x', '決めた日': '2026-01-02', '由来': '今回の答え' },
    { '仮の番号': 2, '決めた値': 'b', '決めた人': 'x', '決めた日': '2026-01-02', '由来': '今回の答え' },
    { '仮の番号': 3, '決めた値': 'c', '決めた人': 'x', '決めた日': '2026-01-01', '由来': '前の回の決定' },
  ],
  '今は決めない': [4, 10],
  ...extra,
});

test('show-result: 見出しと 7 行を出し、前の回の決定を今回の件数と別に数える', { skip: AJV_SKIP }, () => {
  const l = w('s/決めた値の一覧.json', JSON.stringify(list()));
  const o = w('s/元.json', JSON.stringify({ 'テストケース': [] }));
  const n = w('s/新.json', JSON.stringify({ 'テストケース': [] }));
  const r = run('show-result.mjs', l, o, n, '/o/決めた記録-単体.json', '/o/テスト仕様書-単体-仮を決めた版-2.html');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trimEnd().split('\n'), [
    '**仮を決めました**',
    '- 決めた仮の件数: 2 件',
    '- 今は決めない仮の件数: 2 件',
    '- 前の回の決定を使った仮の件数: 1 件',
    '- 前提条件の仮は決まったが、文に決めていない仮が残るテストケース: なし',
    `- 新しい版のテストケースの JSON: ${n}`,
    '- 決めた記録: /o/決めた記録-単体.json',
    '- テスト仕様書の HTML: /o/テスト仕様書-単体-仮を決めた版-2.html',
  ]);
  assert.equal(run('show-result.mjs', path.join(tmp, 'ない.json'), o, n, 'b', 'c').status, 1);
  assert.equal(run('show-result.mjs', l, path.join(tmp, 'ない.json'), n, 'b', 'c').status, 1);
  assert.equal(run('show-result.mjs').status, 2);
});

test('show-result: 前提条件の仮の番号がすべて空になり、今は決めない仮の「仮-<番号>」が文に残るテストケースの ID を挙げる', { skip: AJV_SKIP }, () => {
  const l = w('m/決めた値の一覧.json', JSON.stringify(list()));
  // 元: TC-001(仮 1 を使う。仮-4 が残る)、TC-002(仮 1 を使う。仮-10 だけが残る)、TC-003(仮 1 と仮 4 の番号を持つ)、TC-004(元から番号がなく、仮-4 が残る)、TC-005(元の番号が外れ、残る語は仮-40)
  const before = [
    tc('TC-001', [1], '準備', [{ '手順': '入れる(操作は仮-4)。', '期待結果': '' }]),
    tc('TC-002', [1], '準備', [{ '手順': '入れる。', '期待結果': '仮-10 が出る。' }]),
    tc('TC-003', [1, 4], '準備', [{ '手順': '入れる。', '期待結果': '' }]),
    tc('TC-004', [], '仮-4 の画面', [{ '手順': '入れる。', '期待結果': '' }]),
    tc('TC-005', [1], '準備', [{ '手順': '入れる。', '期待結果': '仮-40 が出る。' }]),
  ];
  const after = [
    tc('TC-001', [], '準備', [{ '手順': '入れる(操作は仮-4)。', '期待結果': '' }]),
    tc('TC-002', [], '準備', [{ '手順': '入れる。', '期待結果': '仮-10 が出る。' }]),
    tc('TC-003', [4], '準備', [{ '手順': '入れる。', '期待結果': '' }]),
    tc('TC-004', [], '仮-4 の画面', [{ '手順': '入れる。', '期待結果': '' }]),
    tc('TC-005', [], '準備', [{ '手順': '入れる。', '期待結果': '仮-40 が出る。' }]),
  ];
  const o = w('m/元.json', JSON.stringify({ 'テストケース': before }));
  const n = w('m/新.json', JSON.stringify({ 'テストケース': after }));
  const r = run('show-result.mjs', l, o, n, '/o/決めた記録-単体.json', '/o/テスト仕様書-単体-仮を決めた版-1.html');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('- 前提条件の仮は決まったが、文に決めていない仮が残るテストケース: TC-001、TC-002\n'), r.stdout);
});

test('show-result: --記録の変更なし を渡すと、決めた記録のパスに「(変更なし)」を添える', { skip: AJV_SKIP }, () => {
  const l = w('r/決めた値の一覧.json', JSON.stringify(list()));
  const o = w('r/元.json', JSON.stringify({ 'テストケース': [] }));
  const n = w('r/新.json', JSON.stringify({ 'テストケース': [] }));
  const r = run('show-result.mjs', l, o, n, '/o/決めた記録-単体.json', '/o/テスト仕様書-単体-仮を決めた版-1.html', '--記録の変更なし');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('- 決めた記録: /o/決めた記録-単体.json(変更なし)\n'));
  assert.ok(!r.stdout.includes(`${n}(変更なし)`));
});

test('show-result: --HTML の変更なし を渡すと、HTML のパスに「(変更なし)」を添える', { skip: AJV_SKIP }, () => {
  const l = w('h/決めた値の一覧.json', JSON.stringify(list()));
  const o = w('h/元.json', JSON.stringify({ 'テストケース': [] }));
  const n = w('h/新.json', JSON.stringify({ 'テストケース': [] }));
  const r = run('show-result.mjs', l, o, n, '/o/決めた記録-単体.json', '/o/テスト仕様書-単体-仮を決めた版-1.html', '--HTML の変更なし');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('- テスト仕様書の HTML: /o/テスト仕様書-単体-仮を決めた版-1.html(変更なし)'));
  assert.ok(!r.stdout.includes(`${n}(変更なし)`));
});

test('show-result: --変更なし を渡すと、新しい版のテストケースの JSON のパスに「(変更なし)」を添える', { skip: AJV_SKIP }, () => {
  const l = w('u/決めた値の一覧.json', JSON.stringify(list()));
  const o = w('u/元.json', JSON.stringify({ 'テストケース': [] }));
  const n = w('u/新.json', JSON.stringify({ 'テストケース': [] }));
  const r = run('show-result.mjs', l, o, n, '/o/決めた記録-単体.json', '/o/テスト仕様書-単体-仮を決めた版-1.html', '--変更なし');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`- 新しい版のテストケースの JSON: ${n}(変更なし)\n`));
  assert.ok(!r.stdout.includes('/o/決めた記録-単体.json(変更なし)'));
});

test('show-result: 形に外れる決めた値の一覧(中間の JSON)で、終了コード 1 で止まる', { skip: AJV_SKIP }, () => {
  const l = w('b/決めた値の一覧.json', JSON.stringify({ '版': '1', '決めた値': [{ '仮の番号': 1 }], '今は決めない': [] }));
  const o = w('b/元.json', '{}');
  const r = run('show-result.mjs', l, o, o, 'b', 'c');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /理由: /);
});
