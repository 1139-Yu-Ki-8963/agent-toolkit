#!/usr/bin/env node
// 目的: select-candidates.mjs が、調べる候補を、依頼の指定、前の回の引き継ぎ、決まりを持つ候補、すべての候補の順で決めるかを確かめる
// 引数: なし
// 読むもの: ../select-candidates.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'select-candidates.mjs');
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const c = (n, 名前, 濃さ, 出典 = `docs/a.md、見出し${n}、1〜2 行`) => ({ 番号: `候補-${n}`, 名前, 出典, 中身の濃さ: 濃さ });
const base = () => ({ 候補の目録: [c(1, '画面：入力画面', '決まりまで書かれている'), c(2, 'API：登録 API', '名前だけ'), c(3, '処理：本登録', '一部だけ')], 候補の指定: [], 候補の選び直し: '選び直さない', 前の回の候補: null });
const decide = (o) => { const r = run(JSON.stringify(o)); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };

test('候補の目録が 0 件のときは、選んだ候補が 0 件で、選び方が「候補がない」', () => {
  assert.deepEqual(decide({ ...base(), 候補の目録: [] }), { 選んだ候補: [], 選び方: '候補がない' });
});
test('候補の指定の語を持つ候補があるときは、その候補だけを選び、「依頼の文面で指定した」', () => {
  assert.deepEqual(decide({ ...base(), 候補の指定: ['登録 API'] }), { 選んだ候補: ['候補-2'], 選び方: '依頼の文面で指定した' });
  assert.deepEqual(decide({ ...base(), 候補の指定: ['候補-3'] }), { 選んだ候補: ['候補-3'], 選び方: '依頼の文面で指定した' });
});
test('候補の指定に当たる候補がないときは、次の決まりで決め、選び方の後ろに理由を付ける', () => {
  assert.deepEqual(decide({ ...base(), 候補の指定: ['棚卸'] }), { 選んだ候補: ['候補-1', '候補-3'], 選び方: '決まりを持つ候補のすべて', 補足: '(候補の指定「棚卸」に当たる候補がない)' });
});
test('前の回の候補のすべてに当たる候補があるときは、選び直さない限り引き継ぐ(名前が変わっても出典が同じなら当てる)', () => {
  const o = { ...base(), 前の回の候補: [{ 名前: '画面：旧い名前', 出典: ' docs/a.md、見出し1、1〜2 行 ' }, { 名前: 'API：登録 API', 出典: 'x' }] };
  assert.deepEqual(decide(o), { 選んだ候補: ['候補-1', '候補-2'], 選び方: '前の回の選択を引き継いだ' });
  assert.equal(decide({ ...o, 候補の選び直し: '選び直す' })['選び方'], '決まりを持つ候補のすべて');
});
test('前の回の候補に当たる候補がないものがあるときは、引き継がずに次の決まりへ進む', () => {
  const o = { ...base(), 前の回の候補: [{ 名前: '画面：消えた画面', 出典: '別の出典' }] };
  assert.equal(decide(o)['選び方'], '決まりを持つ候補のすべて');
});
test('すべての候補が「名前だけ」のときは、すべての候補を選ぶ', () => {
  const o = { ...base(), 候補の目録: [c(1, 'a', '名前だけ'), c(2, 'b', '名前だけ')] };
  assert.deepEqual(decide(o), { 選んだ候補: ['候補-1', '候補-2'], 選び方: 'すべての候補' });
});
test('--input-file でも同じ結果になり、引数の誤りは終了コード 2 で、理由を標準エラーに出す', () => {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'select-candidates-'));
  try {
    const f = path.join(d, 'in.json');
    fs.writeFileSync(f, JSON.stringify(base()));
    assert.equal(run('--input-file', f).status, 0);
    for (const a of [[], ['{'], [JSON.stringify({ ...base(), 候補の選び直し: '?' })], ['--input-file', path.join(d, 'ない.json')]]) {
      const r = run(...a);
      assert.equal(r.status, 2);
      assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
    }
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('番号の形の指定は、番号の数が同じ候補だけに当たり、名前の語の指定は部分一致で当たる', () => {
  const o = { ...base(), 候補の目録: [c(1, '画面：受注登録の画面', '決まりまで書かれている'), c(10, '処理：返品の受付', '一部だけ')] };
  const picked = (w) => decide({ ...o, 候補の指定: [w] })['選んだ候補'];
  assert.deepEqual(picked('候補-1'), ['候補-1']);
  assert.deepEqual(picked('SC-010'), ['候補-10']);
  assert.deepEqual(picked('返品'), ['候補-10']);
});
