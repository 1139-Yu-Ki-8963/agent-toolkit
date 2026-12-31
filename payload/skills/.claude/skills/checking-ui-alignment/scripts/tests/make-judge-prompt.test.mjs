#!/usr/bin/env node
// 目的: 決まり/settle-judgement.sql の --step 指示文 のテスト。指示文に、すべての候補と写真のパスが入ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../決まり/settle-judgement.sql、sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(終わりに消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { runSettle, sampleRoot } from './fixture.mjs';

test('候補の番号と写真のパスを持ち、空欄が残らない', { skip: AJV_SKIP }, async (t) => {
  const { tmp, found } = await sampleRoot(t);
  assert.equal(runSettle(tmp, '指示文').code, 0);
  const text = fs.readFileSync(path.join(tmp, '判定者の指示文.md'), 'utf8');
  for (const c of found.候補) assert.ok(text.includes(`- 番号 ${c.番号}: `));
  assert.ok(!text.includes('<候補の一覧>'));
  assert.ok(text.includes(path.join(tmp, '写真', 'S1-1-1440-1-2.png')));
  assert.match(text, /案 1 幅 1440px は左端 8px/);
});

test('先頭に BOM を持つ候補の一覧は、指示文と判定のどちらも 2 と「JSON として読めない」で止まり、指示文を書かない', { skip: AJV_SKIP }, async (t) => {
  const { tmp } = await sampleRoot(t);
  const list = path.join(tmp, 'ずれの候補の一覧.json');
  fs.writeFileSync(list, `\uFEFF${fs.readFileSync(list, 'utf8')}`);
  fs.rmSync(path.join(tmp, '判定者の指示文.md'), { force: true });
  for (const r of [runSettle(tmp, '指示文'), runSettle(tmp)]) {
    assert.equal(r.code, 2);
    assert.ok(r.err.startsWith(`理由: ${list} を JSON として読めない(`), r.err);
    assert.equal(r.err.trimEnd().split('\n').length, 2, '中止の表示は 2 行');
  }
  assert.ok(!fs.existsSync(path.join(tmp, '判定者の指示文.md')));
});
