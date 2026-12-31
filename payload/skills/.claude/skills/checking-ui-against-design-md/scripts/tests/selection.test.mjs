#!/usr/bin/env node
// 目的: selection.mjs が、承認の記録を形の確かめ付きで読み書きし(ないときは承認 0 件、形に合わないときは Error)、欄「選んだもの」と指紋と規則を持ち、一覧の版と名前が合う最後の承認を選び、使える承認がない理由を返し、今使う承認と同じ中身の承認を重ねて追記しないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の selection.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appendApprovals, linkProblems, pickApproval, readSelection, SELECTION, unusedReason } from '../list-sarif.mjs';

const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'selection-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const V1 = 'a'.repeat(64);
const V2 = 'b'.repeat(64);
const PRINT = `fileQuote/v1:${'0'.repeat(32)}`;
const ap = (version, n) => ({ 一覧: '指摘の一覧.json', 一覧の版: version, 承認した日: '2026-12-01', fix: [{ number: n, fingerprint: PRINT, ruleId: 'Colors-01' }], skip: [], 選んだもの: 'checking-ui-against-design-md のチャットの答え' });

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

test('前と同じ中身に選び直した承認は追記して、最後の 1 件にする', { skip: AJV_SKIP }, () => {
  const f = path.join(dir, '選び直し.json');
  assert.equal(appendApprovals(f, [ap(V1, 1), ap(V1, 2), ap(V1, 1), ap(V1, 1)]), 3);
  assert.equal(pickApproval(readSelection(f), V1, '指摘の一覧.json').fix[0].number, 1);
});

test('欄「選んだもの」がない承認は、形に合うが選ばず、使わない理由を返す。追記しても消さない', { skip: AJV_SKIP }, () => {
  const f = path.join(dir, '前の形.json');
  const { 選んだもの, ...old } = ap(V1, 1);
  fs.writeFileSync(f, JSON.stringify({ 承認: [old] }));
  assert.equal(pickApproval(readSelection(f), V1, '指摘の一覧.json'), null);
  assert.ok(unusedReason(readSelection(f), V1, '指摘の一覧.json', f).includes('欄「選んだもの」がない'), 選んだもの);
  assert.ok(unusedReason(readSelection(f), V2, '指摘の一覧.json', f).includes(`(版 ${'b'.repeat(12)})と合わない`));
  assert.equal(unusedReason({ 承認: [] }, V1, '指摘の一覧.json', f), null);
  assert.equal(appendApprovals(f, [ap(V1, 1)]), 1);
  assert.deepEqual(readSelection(f).承認, [old, ap(V1, 1)]);
});

test('指紋と規則を持たない件がある承認は、形に合うが選ばず、使わない理由を返す', { skip: AJV_SKIP }, () => {
  const f = path.join(dir, '指紋のない形.json');
  for (const old of [{ ...ap(V1, 1), fix: [{ number: 1 }] }, { ...ap(V1, 1), skip: [{ number: 2, reason: '理由' }] }]) {
    fs.writeFileSync(f, JSON.stringify({ 承認: [old] }));
    const sel = readSelection(f);
    assert.equal(pickApproval(sel, V1, '指摘の一覧.json'), null);
    assert.ok(unusedReason(sel, V1, '指摘の一覧.json', f).includes('指紋と規則の番号を持たない'));
  }
});

test('linkProblems は、一覧にない番号、指紋、規則と、番号と指紋の食い違いを外れにし、一時フォルダを残さない', { skip: AJV_SKIP }, () => {
  const other = `screenPlace/v1:${'1'.repeat(32)}`;
  const ids = [{ number: 1, fingerprint: PRINT, ruleId: 'Colors-01' }, { number: 2, fingerprint: other, ruleId: 'Layout-01' }];
  const check = (x) => linkProblems({ fixed_numbers: [x] }, ids).map((b) => b.理由);
  const before = process.env.TMPDIR;
  const own = fs.mkdtempSync(path.join(dir, 'tmpdir-'));
  process.env.TMPDIR = own;
  try {
    assert.deepEqual(check(ids[1]), []);
    assert.ok(check({ ...ids[0], number: 9 }).some((l) => l.includes('/fixed_numbers/0/number: 値 9 が')));
    assert.ok(check({ ...ids[0], fingerprint: other.replace('screenPlace', 'fileLine') }).some((l) => l.includes('/fixed_numbers/0/fingerprint')));
    assert.equal(check({ ...ids[0], number: 2 }).length, 1, '3 つの値はどれも一覧にあるが、別の指摘を指す');
    assert.deepEqual(fs.readdirSync(own), []);
  } finally {
    if (before === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = before;
  }
});

test('シンボリックリンク越しに読み込んでも、形のファイルを見つけて読む', { skip: AJV_SKIP }, async () => {
  const link = path.join(dir, 'リンク');
  fs.symlinkSync(path.dirname(path.dirname(fileURLToPath(import.meta.url))), link, 'dir');
  const linked = await import(pathToFileURL(path.join(link, 'list-sarif.mjs')).href);
  assert.equal(linked.readSelection(path.join(dir, '前の形.json')).承認.length, 2);
});
