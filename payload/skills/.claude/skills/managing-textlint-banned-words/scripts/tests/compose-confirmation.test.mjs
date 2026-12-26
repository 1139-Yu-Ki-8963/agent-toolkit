#!/usr/bin/env node
// 目的: scripts/compose-confirmation.mjs が、書く一覧と確認の文面を作り、上書きの有無を終了コードで分けるかを確かめる
// 引数: なし
// 読むもの: scripts/compose-confirmation.mjs、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from './ajv-skip.mjs';
import { change, DECIDED, decided, ENTRY, makeStage, REQUEST } from './stage.mjs';

const opt = { skip: AJV_SKIP };
function add() {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change({ 追加と変更: [REQUEST], 削除: ['無い語'] }));
  s.put('tmp/語の項目.json', decided([{ 変更の番号: 1, 置き換える項目: [], 項目: [DECIDED] }]));
  return s;
}
test('すべて新しいときは 0 と、3 件の書く一覧', opt, () => {
  const s = add();
  s.run('make-proposal');
  const r = s.run('compose-confirmation');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.書く一覧.length, 3);
  assert.match(out.確認の文面, /\*\*辞書に「概ね」を追加します\*\*[\s\S]*hooks の登録: /, '見出しは、辞書に入る語だけを言い、hooks を登録することも言う');
  assert.match(out.確認の文面, /今の辞書にないので、何も除きません/);
});
test('上書きがあるときは 4、すべて同じときは 3', opt, () => {
  const s = add();
  s.put('work/linter/ai-words-dict.json', { entries: [] });
  s.run('make-proposal');
  const r = s.run('compose-confirmation');
  assert.equal(r.status, 4, r.stderr);
  assert.equal(JSON.parse(r.stdout).上書きするパス.length, 1);
  s.put('work/linter/ai-words-dict.json', { entries: [ENTRY] });
  s.put('work/linter/.textlintrc.json', s.read('tmp/案/.textlintrc.json'));
  s.put('work/.claude/settings.json', s.read('tmp/案/settings.json'));
  assert.equal(s.run('compose-confirmation').status, 3);
});
test('見送った語と、古い形の置き換えを文面に出す', opt, () => {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  s.put('work/linter/ai-words-dict.json', { entries: [ENTRY] });
  s.put('work/.claude/settings.json', { hooks: { PostToolUse: [{ matcher: 'Write', hooks: [{ type: 'command', command: `x ${s.root}/work/linter/.textlintrc.json` }] }] } });
  s.put('tmp/見送った項目.json', { 版: '1', 見送った項目: [{ 語: '概ね', 使い方: 'x', 理由: '分けられない', 代わり: '規約に追加する', 項目の文字列: JSON.stringify(ENTRY), 依頼の文字列: '[]' }] });
  s.run('make-proposal');
  const text = JSON.parse(s.run('compose-confirmation').stdout).確認の文面;
  assert.match(text, /「概ね」は辞書に追加できません/);
  assert.match(text, /今の辞書にある同じ語の項目も除きます/);
  assert.match(text, /hooks の置き換え/);
});
test('今の辞書にない語の変更は、追加になることを知らせる', opt, () => {
  const s = add();
  s.put('tmp/変更の内容.json', change({ 追加と変更: [{ ...REQUEST, 種別: '変更' }] }));
  s.run('make-proposal');
  assert.match(JSON.parse(s.run('compose-confirmation').stdout).確認の文面, /変更の依頼ですが、今の辞書にないので/);
});
test('案がないときは 5', opt, () => {
  assert.equal(add().run('compose-confirmation').status, 5);
});
