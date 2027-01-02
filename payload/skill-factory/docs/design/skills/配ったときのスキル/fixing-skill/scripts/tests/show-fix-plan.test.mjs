#!/usr/bin/env node
// 目的: show-fix-plan.mjs が、直しの記録の承認の文面を、見出しと 2 行、対ごとの「指摘 <指摘の番号>(<種類>)」の 7 行の塊、「承認のあとに AI が行う作業」の塊の形で、1 字も違えずに出すかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-fix-plan.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-fix-plan.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-fix-plan-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('承認の文面を決めた形で出す', () => {
  fs.writeFileSync(path.join(tmp, '仕分けの結果.json'), JSON.stringify({ 指摘: [
    { 番号: '1', 種類: 'ユーザーの依頼', 起きたこと: '題名を手順書の題名にする', 直す理由: '題名を手順書の題名にする', 変わる動き: 'なし' },
    { 番号: '2', 種類: 'ユーザーの依頼', 起きたこと: '読めないメモを空のメモにせず、止める', 直す理由: '読めないメモを空のメモにせず、止める', 変わる動き: '2 中止の条件' },
  ] }));
  fs.writeFileSync(path.join(tmp, '直しの記録.json'), JSON.stringify({ 直し: [
    { 指摘の番号: '2', ファイル: 'SKILL.md', 前の文: '読めなかったときは、空のメモとして扱う。', 後の文: '読めなかったときは、中止する。', 'step の変更': 'なし' },
    { 指摘の番号: '1', ファイル: 'SKILL.md', 前の文: '# メモの要約', 後の文: '# メモの要約の手順', 'step の変更': 'なし' },
  ] }));
  const r = spawnSync(process.execPath, [script, tmp, 'skills/sample-memo'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, [
    '**1、2 の不合格を直すために、sample-memo を直す承認を求めます**',
    '- 止まっていること: この直しの承認待ち',
    '- 段階: スキル開発の流れの 8 番目(テスト実行)。突き合わせの指摘の一覧から直すときは 6 番目(静的検証)',
    '',
    '**指摘 2(ユーザーの依頼)**',
    '- ファイル: skills/sample-memo/SKILL.md',
    '- 起きたこと: 読めないメモを空のメモにせず、止める',
    '- 直す理由: 読めないメモを空のメモにせず、止める',
    '- 変わる動き: 2 中止の条件',
    '- step の変更: なし',
    '- 前の文: 読めなかったときは、空のメモとして扱う。',
    '- 後の文: 読めなかったときは、中止する。',
    '',
    '**指摘 1(ユーザーの依頼)**',
    '- ファイル: skills/sample-memo/SKILL.md',
    '- 起きたこと: 題名を手順書の題名にする',
    '- 直す理由: 題名を手順書の題名にする',
    '- 変わる動き: なし',
    '- step の変更: なし',
    '- 前の文: # メモの要約',
    '- 後の文: # メモの要約の手順',
    '',
    '**承認のあとに AI が行う作業**',
    '- 流し直し: AI は、直したケースに応じて designing-skill-test-scenarios と testing-skill-with-template で流し直す',
    '',
  ].join('\n'));
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
