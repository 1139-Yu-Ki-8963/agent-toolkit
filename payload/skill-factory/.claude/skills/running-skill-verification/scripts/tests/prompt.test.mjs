#!/usr/bin/env node
// 目的: prompt.mjs が、差分のまとまりを作り、案件のパスを見つけ、プロンプトの文でパスを置き換えるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PROMPT, setup } from './fixture.mjs';
import { forbidden, hunks, promptText } from '../prompt.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('prompt.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('prompt');
  try {
    assert.deepEqual(hunks('a\nb\nc', 'a\nx\nc'), [{ 行: 1, 前: 'b', 後: 'x' }]);
    assert.deepEqual(hunks('a', 'a\nb'), [{ 行: 1, 前: '', 後: 'b' }]);
    const plan = { 題材: p.subject, 検証用のフォルダ: p.verification, 検証計画書のパス: p.plan, skills: [], 写さないパス: [] };
    assert.deepEqual(forbidden(plan, '.claude/skills/x と scripts/a.mjs'), []);
    assert.equal(forbidden(plan, '置き場は /var/data/file').length > 0, true);
    assert.equal(promptText(plan, [], { 理由: [], 決まりの直しの案: [] }), '');
    const diff = [{ 番号: 1, skill: 'sample-listing', ファイル: 'SKILL.md', 位置: 'ファイルの先頭', 前の文: p.subject + '/a', 後の文: 'b' }];
    const text = promptText(plan, diff, { ...PROMPT, 決まりの直しの案: [] });
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(text, /^元のスキルを直すプロンプト/);
    assert.ok(!text.includes(p.subject), '案件のパスは置き換える');
  } finally {
    p.remove();
  }
});
