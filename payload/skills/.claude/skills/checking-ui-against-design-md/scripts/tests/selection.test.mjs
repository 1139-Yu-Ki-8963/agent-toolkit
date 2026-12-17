#!/usr/bin/env node
// 目的: selection.mjs が、承認の記録を形の確かめ付きで読み書きし(ないときは承認 0 件、形に合わないときは Error)、一覧の版と名前が合う最後の承認を選び、同じ中身の承認を重ねて追記せず、一覧の Markdown の章「決めてもらうこと」から勧める案の番号を読むことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の selection.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appendApprovals, pickApproval, readSelection, recommendedFromMd, SELECTION } from '../selection.mjs';

const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'selection-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const V1 = 'a'.repeat(64);
const V2 = 'b'.repeat(64);
const ap = (version, n) => ({ 一覧: '指摘の一覧.json', 一覧の版: version, 承認した日: '2026-12-01', fix: [{ number: n }], skip: [] });

test('ないファイルは承認 0 件で、形に合わない中身(版が 12 桁、書いていない欄)は Error', () => {
  assert.deepEqual(readSelection(path.join(dir, 'ない.json')), { 承認: [] });
  const f = path.join(dir, 'bad.json');
  fs.writeFileSync(f, JSON.stringify({ 承認: [{ ...ap(V1, 1), 一覧の版: 'abc123abc123' }] }));
  assert.throws(() => readSelection(f), (e) => e.lines.some((l) => l.includes('正規表現')));
  fs.writeFileSync(f, JSON.stringify({ 承認: [{ ...ap(V1, 1), 確かめの印: 'x' }] }));
  assert.throws(() => readSelection(f), (e) => e.lines.some((l) => l.includes('形にない欄がある')));
});

test('追記だけで残し、同じ中身は追記せず、一覧の版と名前が合う最後の承認を選ぶ', () => {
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

test('勧める案の番号は、一覧の Markdown の章「決めてもらうこと」の行から読み、後ろのファイルが同じ番号を上書きする', () => {
  const md = (n) => path.join(dir, `m${n}.md`);
  fs.writeFileSync(md(1), '## 指摘\n\n**1. 直す**\n- 勧める案と理由: 案 9。x\n\n## 決めてもらうこと\n\n**3. 規則 場所 の直し方を決める**\n- 勧める案と理由: 案 2。理由\n');
  fs.writeFileSync(md(2), '## 決めてもらうこと\n\n**3. 規則 場所 の直し方を決める**\n- 勧める案と理由: 案 1。理由\n');
  assert.deepEqual([...recommendedFromMd([md(1)])], [[3, 2]]);
  assert.deepEqual([...recommendedFromMd([md(1), md(2), path.join(dir, 'ない.md')])], [[3, 1]]);
});
