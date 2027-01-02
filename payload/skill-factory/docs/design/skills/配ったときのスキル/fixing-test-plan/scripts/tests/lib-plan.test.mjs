#!/usr/bin/env node
// 目的: lib-plan.mjs の applyFixes が、見出しを使うケースが 1 件のときに見出しの下に追加すること、前提の状況が「なし」のときに見出し「ケース <番号> の前提の状況」を作り、章の「なし」の行を消すこと、セルの | を \| にすること、元のファイルの形の行を作ること、ないケースで error を返すことと、resolvePath と toCell を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の lib-plan.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { applyFixes, resolvePath, toCell, fileLines } from '../lib-plan.mjs';

const PLAN = [
  '# テスト計画書: x', '', '## テストケースの一覧', '',
  '| 番号 | 前提の状況 | 期待する結果 | 判定 |', '|---|---|---|---|',
  '| 1 | 置き場 | 古い \\| 期待 | 値を比べる |', '| 2 | なし | 古い | 値を比べる |', '',
  '## 前提の状況として置くファイルとコマンド', '', '### 置き場', '', '- 状態: ない: a.txt', '', '## シナリオテストの表', '', '| シナリオの番号 |', '|---|', '| S1 |', '',
].join('\n');
const fx = (cases) => ({ ケース: cases, ユーザーに見せる一覧: [] });

test('見出しを使うケースが 1 件のときは、見出しの下の最後に追加する', () => {
  const r = applyFixes(PLAN, fx([{ ケースの番号: '1', 期待する結果: { 直すか: '直す', 後の文: '新しい | 期待' }, 追加するファイル: [{ パス: 'b.txt', 既にある: 'いいえ', 中身: 'x\n' }] }]));
  assert.equal(r.error, null);
  assert.match(r.text, /\| 1 \| 置き場 \| 新しい \\| 期待 \| 値を比べる \|/);
  assert.match(r.text, /### 置き場\n\n- 状態: ない: a.txt\n\n- パス: b.txt\n- 中身:\n\n```\nx\n```\n\n## シナリオテストの表/);
  assert.deepEqual(r.fixed, ['1']);
  assert.equal(r.cases[0].前提の状況, null);
});

test('前提の状況が「なし」のときは、新しい見出しを作り、章の「なし」の行を消す', () => {
  // 見出しが 1 つもなく「なし」だけの章に追加するときの形を確かめるため、章の中身を置き換えた計画書を作る
  const plan = PLAN.replace('### 置き場\n\n- 状態: ない: a.txt\n', 'なし\n');
  const r = applyFixes(plan, fx([{ ケースの番号: '2', 期待する結果: { 直すか: '直さない' }, 追加するファイル: [{ パス: 'c.md', 既にある: 'はい', 元のファイル: '~' + '/x/c.md', 変える箇所: [{ 変える前の文: 'A', 変えた後の文: 'B' }] }] }]));
  assert.match(r.text, /\| 2 \| ケース 2 の前提の状況 \| 古い \|/);
  assert.match(r.text, /## 前提の状況として置くファイルとコマンド\n\n### ケース 2 の前提の状況\n\n- パス: c.md\n- 元のファイル: ~\/x\/c.md\n- 変える前の文:\n\n```\nA\n```\n- 変えた後の文:\n\n```\nB\n```\n\n## シナリオテストの表/);
});

test('同じ文の期待する結果は直さず、ないケースは error を返す', () => {
  assert.deepEqual(applyFixes(PLAN, fx([{ ケースの番号: '2', 期待する結果: { 直すか: '直す', 後の文: '古い' }, 追加するファイル: [] }])).fixed, []);
  assert.match(applyFixes(PLAN, fx([{ ケースの番号: '9', 期待する結果: { 直すか: '直さない' }, 追加するファイル: [] }])).error, /ケース 9/);
});

test('resolvePath は ~ をホームのフォルダに、相対パスを今のフォルダからのパスにし、toCell と fileLines は形を作る', () => {
  assert.equal(resolvePath('~' + '/a'), path.join(os.homedir(), 'a'));
  assert.equal(resolvePath('a/b'), path.resolve('a/b'));
  assert.equal(toCell('a|b\nc'), 'a\\|b c');
  assert.deepEqual(fileLines({ パス: 'p', 既にある: 'いいえ', 中身: 'a ``` b' }).slice(-3), ['````', 'a ``` b', '````']);
});
