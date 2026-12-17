#!/usr/bin/env node
// 目的: selection.mjs が、承認の記録を形の確かめ付きで読み書きし(ないときは承認 0 件、形に合わないときは Error)、一覧の版と名前が合う最後の承認を選び、同じ中身の承認を重ねて追記しないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の selection.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appendApprovals, pickApproval, readSelection, SELECTION } from '../selection.mjs';

const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'selection-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const V1 = 'a'.repeat(64);
const V2 = 'b'.repeat(64);
const ap = (version, n) => ({ 一覧: '指摘の一覧.json', 一覧の版: version, 承認した日: '2026-12-01', fix: [{ number: n }], skip: [] });

test('ないファイルは承認 0 件で、形に合わない中身(版が 12 桁、書いていない欄)は Error', { skip: AJV_SKIP }, () => {
  assert.deepEqual(readSelection(path.join(dir, 'ない.json')), { 承認: [] });
  const f = path.join(dir, 'bad.json');
  fs.writeFileSync(f, JSON.stringify({ 承認: [{ ...ap(V1, 1), 一覧の版: 'abc123abc123' }] }));
  assert.throws(() => readSelection(f), (e) => e.lines.some((l) => l.includes('正規表現')));
  fs.writeFileSync(f, JSON.stringify({ 承認: [{ ...ap(V1, 1), 確かめの印: 'x' }] }));
  assert.throws(() => readSelection(f), (e) => e.lines.some((l) => l.includes('形にない欄がある')));
});

test('追記だけで残し、同じ中身は追記せず、一覧の版と名前が合う最後の承認を選ぶ', { skip: AJV_SKIP }, () => {
  const f = path.join(dir, SELECTION);
  assert.equal(appendApprovals(f, [ap(V1, 1), ap(V2, 2)]), 2);
  assert.equal(appendApprovals(f, [ap(V1, 1)]), 0);
  assert.equal(appendApprovals(f, [ap(V1, 3)]), 1);
  const sel = readSelection(f);
  assert.deepEqual(sel.承認.map((x) => x.fix[0].number), [1, 2, 3]);
  assert.equal(pickApproval(sel, V1, '指摘の一覧.json').fix[0].number, 3);
  assert.equal(pickApproval(sel, V2, '指摘の一覧.json').fix[0].number, 2);
  assert.equal(pickApproval(sel, 'c'.repeat(64), '指摘の一覧.json'), null);
  assert.equal(pickApproval(sel, V1, '調べ直しの結果.json'), null);
});
