#!/usr/bin/env node
// 目的: scripts/決まり/登録の状態.sql と 決まり/案.sql が、登録の状態を見分け、辞書と settings.json を組み立てるかを確かめる
// 引数: なし
// 読むもの: scripts/決まり/登録の状態.sql、scripts/決まり/案.sql、stage.mjs
// 書くもの: 一時フォルダの中のテストのファイル。テストの終わりに stage.mjs の後始末(rmSync)が消す
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { change, DECIDED, decided, ENTRY, makeStage, REQUEST } from './stage.mjs';

const opt = { skip: AJV_SKIP };
const command = (c) => ({ type: 'command', command: c });
const hookState = (s) => JSON.parse(s.current().stdout).hooksの状態;
const settingsOf = (s) => { const r = s.propose(); assert.equal(r.status, 0, r.stderr); return s.exists('tmp/案/settings.json') ? s.read('tmp/案/settings.json') : null; };
function stage(settings) {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change());
  s.put('work/.claude/settings.json', settings(s));
  return s;
}
test('登録がないときは、ほかの項目を残して最後に加え、あるときは書かない', opt, () => {
  const before = { model: 'x', hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [command('a')] }], Stop: [] } };
  const s = stage(() => before);
  const after = settingsOf(s);
  assert.equal(after.model, 'x');
  assert.deepEqual(after.hooks.PostToolUse[0], before.hooks.PostToolUse[0]);
  assert.equal(after.hooks.PostToolUse[1].hooks[0].command, `node "${s.root}/skill/scripts/textlint-hook.js" "${s.root}/work/linter/.textlintrc.json" "${s.root}/skill/.tools/node_modules/textlint/bin/textlint.js"`);
  s.put('work/.claude/settings.json', after);
  assert.equal(hookState(s), 'あり');
  assert.equal(settingsOf(s), null);
});
test('古い形の 2 項目を 1 つの新しい項目に置き換え、別の道具のコマンドを残す', opt, () => {
  const old = (s) => command(`textlint --config ${s.root}/work/linter/.textlintrc.json`);
  const s = stage((x) => ({ hooks: { PostToolUse: [{ matcher: 'Write', hooks: [old(x), command('b')] }, { matcher: 'Bash', hooks: [command('a')] }, { matcher: 'Edit', hooks: [old(x)] }] } }));
  assert.equal(hookState(s), '古い形');
  const items = settingsOf(s).hooks.PostToolUse;
  assert.deepEqual(items.map((i) => i.matcher), ['Write|Edit', 'Write', 'Bash']);
  assert.deepEqual(items[1].hooks, [command('b')]);
});
// 辞書の案。groups は、組ごとの変更の番号と置き換える項目
function dictionaryOf(current, more, groups) {
  const s = makeStage();
  s.put('tmp/変更の内容.json', change(more));
  s.put('work/linter/ai-words-dict.json', current);
  s.put('tmp/語の項目.json', decided(groups.map((g) => ({ ...g, 項目: [{ ...DECIDED, usage: '新しい' }] }))));
  assert.equal(s.propose().status, 0);
  return s.read('tmp/案/ai-words-dict.json');
}
test('置き換え、同じ語の後ろへの追加、削除を、辞書の並びを保って行う', opt, () => {
  const current = { note: 'x', entries: [ENTRY, { ...ENTRY, word: '別' }] };
  const group = (置き換える項目) => [{ 変更の番号: 1, 置き換える項目 }];
  const replaced = dictionaryOf(current, { 追加と変更: [REQUEST], 削除: ['別'] }, group([1]));
  assert.deepEqual(replaced.entries.map((e) => [e.word, e.usage]), [['概ね', '新しい']]);
  assert.equal(replaced.note, 'x');
  const added = dictionaryOf(current, { 追加と変更: [REQUEST] }, group([]));
  assert.deepEqual(added.entries.map((e) => [e.word, e.usage]), [['概ね', ENTRY.usage], ['概ね', '新しい'], ['別', ENTRY.usage]]);
});
test('変更の件数を超える番号の組は、今の項目の語と言い換えを保つ', opt, () => {
  const made = dictionaryOf({ entries: [{ ...ENTRY, word: '別' }] }, {}, [{ 変更の番号: 1, 置き換える項目: [1] }]);
  assert.deepEqual([made.entries[0].word, made.entries[0].replacement, made.entries[0].usage], ['別', ENTRY.replacement, '新しい']);
});
