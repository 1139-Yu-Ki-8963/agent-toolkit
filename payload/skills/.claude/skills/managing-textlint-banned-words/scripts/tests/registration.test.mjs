#!/usr/bin/env node
// 目的: scripts/registration.mjs が、登録の状態を見分け、辞書と settings.json を組み立てるかを確かめる
// 引数: なし
// 読むもの: scripts/registration.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDictionary, buildSettings, commandPaths, hookState } from '../registration.mjs';
import { DECIDED, ENTRY, REQUEST } from './stage.mjs';

const paths = commandPaths('/work/linter', '/skill/.tools');
const command = (c) => ({ type: 'command', command: c });

test('登録がないときは、ほかの項目を残して最後に加え、あるときは書かない', () => {
  const before = { model: 'x', hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [command('a')] }], Stop: [] } };
  const after = buildSettings(before, paths);
  assert.equal(after.model, 'x');
  assert.deepEqual(after.hooks.PostToolUse[0], before.hooks.PostToolUse[0]);
  assert.equal(after.hooks.PostToolUse[1].hooks[0].command, 'node "/skill/scripts/textlint-hook.js" "/work/linter/.textlintrc.json" "/skill/.tools/node_modules/textlint/bin/textlint.js"');
  assert.equal(hookState(after, paths), 'あり');
  assert.equal(buildSettings(after, paths), null);
});
test('古い形の 2 項目を 1 つの新しい項目に置き換え、別の道具のコマンドを残す', () => {
  const old = command('textlint --config /work/linter/.textlintrc.json');
  const before = { hooks: { PostToolUse: [{ matcher: 'Write', hooks: [old, command('b')] }, { matcher: 'Bash', hooks: [command('a')] }, { matcher: 'Edit', hooks: [old] }] } };
  assert.equal(hookState(before, paths), '古い形');
  const items = buildSettings(before, paths).hooks.PostToolUse;
  assert.deepEqual(items.map((i) => i.matcher), ['Write|Edit', 'Write', 'Bash']);
  assert.deepEqual(items[1].hooks, [command('b')]);
});
test('置き換え、同じ語の後ろへの追加、削除を、辞書の並びを保って行う', () => {
  const other = { ...ENTRY, word: '別' };
  const current = { note: 'x', entries: [ENTRY, other] };
  const change = { 追加と変更: [REQUEST], 削除: ['別'] };
  const group = (置き換える項目) => [{ 変更の番号: 1, 置き換える項目, 項目: [{ ...DECIDED, usage: '新しい' }] }];
  const replaced = buildDictionary(current, change, group([1]), []);
  assert.deepEqual(replaced.entries.map((e) => [e.word, e.usage]), [['概ね', '新しい']]);
  assert.equal(replaced.note, 'x');
  const added = buildDictionary(current, { ...change, 削除: [] }, group([]), []);
  assert.deepEqual(added.entries.map((e) => [e.word, e.usage]), [['概ね', ENTRY.usage], ['概ね', '新しい'], ['別', ENTRY.usage]]);
});
test('変更の件数を超える番号の組は、今の項目の語と言い換えを保つ', () => {
  const made = buildDictionary({ entries: [{ ...ENTRY, word: '別' }] }, { 追加と変更: [], 削除: [] }, [{ 変更の番号: 1, 置き換える項目: [1], 項目: [DECIDED] }], []);
  assert.deepEqual([made.entries[0].word, made.entries[0].replacement], ['別', ENTRY.replacement]);
});
