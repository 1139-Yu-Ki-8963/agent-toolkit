#!/usr/bin/env node
// 目的: build-candidate-choices.mjs が、確かめた部品の候補の 1 件ごとの行を持ち、入力欄と保存のボタンを持たない、見るだけの 1 ファイルの HTML を書き、外を読む要素を持たず、script を閉じる文字を候補の文に混ぜられないことと、一覧が形に合わないときと引数が足りないときに終了コード 2 で止まることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-candidate-choices.mjs、スキルのフォルダの assets/skill-output-theme.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { candidateId } from '../choice-lib.mjs';
import { collect } from '../collect-inventory.mjs';
import { writeInventory } from '../inventory-file.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const list = path.join(tmp, '確かめた部品の候補.json');
fs.writeFileSync(list, JSON.stringify({ 候補: Array.from({ length: 12 }, (_, i) => {
  const c = { 番号: i + 1, 名前: `div.c${i + 1}`, ファイル: 'a.js', 行: i + 1, 引用: i === 0 ? '</script><b>' : `x${i}`, 部品と見た理由: '理由' };
  return { 識別: candidateId(c), ...c };
}), 外した候補: [] }));
const results = path.join(tmp, 'r');
fs.mkdirSync(results);
// 候補の引用がある、プロジェクトのファイルと、その調べた結果。
const project = path.join(tmp, 'project');
fs.mkdirSync(project);
fs.writeFileSync(path.join(project, 'a.html'), '<p>a</p>\n');
fs.writeFileSync(path.join(project, 'a.js'), Array.from({ length: 12 }, (_, i) => `${i === 0 ? '</script><b>' : `x${i}`}\n`).join(''));
// Ajv を読めない環境では、このあとの確かめを飛ばすので、調べた結果も書かない
if (!AJV_SKIP) writeInventory(path.join(results, '画面の見た目の現状調査結果.json'), collect(project, '2026-01-15T09:00'));
// 共通の切り替えの JS(assets/skill-output-theme.js)の script。候補の画面の script だけを確かめるときに除く
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(HERE, '..', '..', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;
const withoutTheme = (html) => html.replace(THEME_SCRIPT, '');
const run = () => spawnSync(process.execPath, [path.join(HERE, '..', 'build-candidate-choices.mjs'), list, results], { encoding: 'utf8' });

test('候補ごとの行を持ち、入力欄と保存のボタンを持たない HTML を書き、HTML のパスを出す', { skip: AJV_SKIP }, () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const out = path.join(results, '部品の候補の選択.html');
  assert.deepEqual(JSON.parse(r.stdout), { 'HTML のパス': out, 候補の件数: 12 });
  const html = fs.readFileSync(out, 'utf8');
  assert.equal((html.match(/<li data-number=/g) ?? []).length, 12);
  assert.ok(html.includes(THEME_SCRIPT), '明るい表示と暗い表示の切り替えの JS を <head> の中に持つ');
  const own = withoutTheme(html);
  // 似た名前のタグを当てないように、タグの名前の終わりを語の切れ目で見る
  assert.doesNotMatch(own, /<(input|textarea|select|button|form|script)\b/i, '見るだけの HTML は、入力欄とボタンとこのスキルの script を持たない');
  // 外のファイルを読む書き方がないことを見る。JavaScript の名前の一部の url( を当てないように、前の 1 文字を見る
  assert.doesNotMatch(own, /<(link|img|iframe)\b|src=|[^A-Za-z]url\(/i);
  assert.ok(own.includes('&lt;/script&gt;&lt;b&gt;'), '候補の文は、要素にしない');
  // ファイルを読む順は環境で変わるので、名前の順にそろえて比べる
  assert.deepEqual(fs.readdirSync(results).sort(), ['画面の見た目の現状調査結果.json', '部品の候補の選択.html'].sort(), '部品の候補の選択の JSON は書かない');
});

test('一覧が形に合わないときは、終了コード 2', { skip: AJV_SKIP }, () => {
  const bad = path.join(tmp, 'bad.json');
  fs.writeFileSync(bad, '{"候補":[{}]}');
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'build-candidate-choices.mjs'), bad, results]).status, 2);
});

test('引数が足りないときは、終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'build-candidate-choices.mjs')]).status, 2);
});
