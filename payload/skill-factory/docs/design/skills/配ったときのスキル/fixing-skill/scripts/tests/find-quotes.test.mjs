#!/usr/bin/env node
// 目的: find-quotes.mjs が、指摘に 1 から番号を付け、同じ文の別の行を指す指摘をまとめず、引用された文を対象のスキルのフォルダの中から探して、見つからない指摘の欄「古い指摘」を true にし、見つかった箇所が同じ指摘を番号の小さい 1 件にまとめ、tests/ の下を探さず、指摘の行が指すファイルを読めないときに中止するかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-quotes.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'find-quotes.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-quotes-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const skill = path.join(tmp, 'skill');
fs.mkdirSync(path.join(skill, 'tests'), { recursive: true });
fs.writeFileSync(path.join(skill, 'SKILL.md'), '# メモ\n\n読めなかったときは、空のメモとして扱う。\n\n同じ行\n\n同じ行\n');
fs.writeFileSync(path.join(skill, 'tests', 'テスト計画書.md'), 'テストだけにある文\n');
const run = (src) => {
  const d = fs.mkdtempSync(path.join(tmp, 'w-'));
  fs.writeFileSync(path.join(d, '出どころの内容.json'), JSON.stringify(src));
  const r = spawnSync(process.execPath, [script, d, skill], { encoding: 'utf8' });
  return { r, out: r.status === 0 ? JSON.parse(fs.readFileSync(path.join(d, '探した指摘の一覧.json'), 'utf8')) : null };
};

test('ユーザーの依頼の一覧の前の文を探し、古い指摘と同じ箇所の指摘をまとめる', () => {
  const row = (before) => ({ 表: 'ユーザーの依頼の一覧', 値: { ファイルのパス: 'SKILL.md', 前の文: before, 後の文: 'x', 直す理由: 'y' } });
  const { r, out } = run({ 出どころの種類: 'ユーザーの依頼の一覧', 指摘: [row('`読めなかったときは、空のメモとして扱う。`'), row('ない文'), row('読めなかったときは、空のメモとして扱う。'), row('テストだけにある文')] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(out.指摘.map((f) => [f.番号, f.古い指摘]), [[1, false], [2, true], [4, true]]);
  assert.deepEqual(out.指摘[0].見つかった箇所, [{ ファイル: 'SKILL.md', 行: 3 }]);
  assert.deepEqual(out.指摘[0].まとめた指摘の番号, [3]);
});

test('checking-skill-with-template の指摘は、ファイル:行の行の文を引用された文にし、読めないファイルで中止する', () => {
  const { r, out } = run({ 出どころの種類: '突き合わせの指摘の一覧', 指摘: [{ 表: '規約の突き合わせ', 値: { 規則: 'a', 'ファイル:行': `${path.join(skill, 'SKILL.md')}:1`, 違反の内容: 'b', 直し方の案: 'c' } }] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(out.指摘[0].引用された文, '# メモ');
  assert.equal(out.指摘[0].古い指摘, false);
  const same = run({ 出どころの種類: '突き合わせの指摘の一覧', 指摘: [5, 7].map((n) => ({ 表: '規約の突き合わせ', 値: { 規則: 'a', 'ファイル:行': `${path.join(skill, 'SKILL.md')}:${n}`, 違反の内容: 'b', 直し方の案: 'c' } })) });
  assert.deepEqual(same.out.指摘.map((f) => [f.番号, f.見つかった箇所[0].行]), [[1, 5], [2, 7]], '同じ文の別の行を指す 2 件は、まとめない');
  const bad = run({ 出どころの種類: '突き合わせの指摘の一覧', 指摘: [{ 表: '雛形の突き合わせ', 値: { 対象の箇所: `${path.join(skill, 'scripts')}:3` } }] });
  assert.equal(bad.r.status, 1);
  assert.match(bad.r.stderr, /^理由: 指摘の行が指す .* を読めない。\nユーザーが次にすること: /);
});
