#!/usr/bin/env node
// 目的: approval-record.mjs が、承認を追記だけで残し(前の承認を書き換えず、同じ版と印の承認を重ねて追記せず)、一覧の版が今の決定の候補と合う最後の承認を取り出し、形のファイルに合わない承認の記録を読まずに止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の approval-record.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appendApproval, APPROVAL_NAME, latestApproval, readApprovals, todayText } from '../approval-record.mjs';

const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'approval-record-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const V1 = 'a'.repeat(64);
const V2 = 'b'.repeat(64);
const file = (dir) => path.join(dir, APPROVAL_NAME);

test('承認は、追記だけで残り、前の承認を書き換えず、同じ版と印の承認を重ねて追記しない', { skip: AJV_SKIP }, () => {
  const dir = fs.mkdtempSync(path.join(D, 'append-'));
  assert.deepEqual(readApprovals(dir), [], '記録がないときは、空');
  assert.equal(appendApproval(dir, V1, '11111111', '2026-12-01'), true);
  const first = fs.readFileSync(file(dir), 'utf8');
  assert.equal(appendApproval(dir, V1, '11111111', '2026-12-02'), false, '同じ版と印は、追記しない');
  assert.equal(fs.readFileSync(file(dir), 'utf8'), first);
  assert.equal(appendApproval(dir, V1, '22222222', '2026-12-03'), true);
  assert.equal(appendApproval(dir, V2, '22222222', '2026-12-04'), true);
  const all = readApprovals(dir);
  assert.deepEqual(all.map((a) => [a['一覧の版'].slice(0, 1), a['選択の確かめの印'], a['承認した日']]), [['a', '11111111', '2026-12-01'], ['a', '22222222', '2026-12-03'], ['b', '22222222', '2026-12-04']]);
  assert.deepEqual(Object.keys(all[0]), ['識別', '番号', '一覧', '一覧の版', '承認した日', '選択の確かめの印']);
  assert.deepEqual(all.map((a) => a.番号), ['A001', 'A002', 'A003']);
  assert.equal(new Set(all.map((a) => a.識別)).size, 3);
  assert.match(all[0].識別, /^a-[0-9a-f]{16}$/);
  assert.ok(fs.readFileSync(file(dir), 'utf8').startsWith(first.slice(0, first.indexOf('    }') + 5)), '前の承認の文字は、そのまま先頭に残る');
});

test('一覧の版が今の決定の候補と合う、最後の承認を取り出し、合う承認がなければ取り出さない', { skip: AJV_SKIP }, () => {
  const dir = fs.mkdtempSync(path.join(D, 'latest-'));
  appendApproval(dir, V1, '11111111', '2026-12-01');
  appendApproval(dir, V1, '22222222', '2026-12-02');
  appendApproval(dir, V2, '33333333', '2026-12-03');
  assert.equal(latestApproval(readApprovals(dir), V1)['選択の確かめの印'], '22222222');
  assert.equal(latestApproval(readApprovals(dir), V2)['選択の確かめの印'], '33333333');
  assert.equal(latestApproval(readApprovals(dir), 'c'.repeat(64)), undefined, '版が今の一覧と違う承認は、使わない');
});

test('形のファイルに合わない承認の記録は、読まずに止まる', () => {
  const dir = fs.mkdtempSync(path.join(D, 'bad-'));
  const bad = (body) => { fs.writeFileSync(file(dir), JSON.stringify(body)); return assert.throws(() => readApprovals(dir), /形のファイルと合わない/); };
  bad({ 承認: [] });
  bad({ 承認: [{ 一覧: '決定の候補.json', 一覧の版: 'abc', 承認した日: '2026-12-01', 選択の確かめの印: '11111111' }] });
  bad({ 承認: [{ 一覧: '決定の候補.json', 一覧の版: V1, 承認した日: '2026-12-01', 選択の確かめの印: '11111111', 余り: 1 }] });
  bad({ 承認: [{ 一覧: 'ほか.json', 一覧の版: V1, 承認した日: '2026-12-01', 選択の確かめの印: '11111111' }] });
  fs.writeFileSync(file(dir), '{ 壊れた');
  assert.throws(() => appendApproval(dir, V1, '11111111'), /形のファイルと合わない/, '壊れた記録に追記しない');
});

test('承認した日は、年月日の形の文字列になる', () => {
  assert.match(todayText(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(todayText(new Date(2026, 0, 5)), '2026-01-05');
});
