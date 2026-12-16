#!/usr/bin/env node
// 目的: find-references.mjs が、観点を直すときに前の観点の参照を持つファイルを集め、消すときに消す規則への参照の行を集め、どちらでもないときに「なし」を書き、読めないファイルで 1 と中止の 2 行で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-references.mjs と find-rule-set.mjs、見本/入力/ と見本/結果/ の下のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'find-references.mjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-references-')));
after(() => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
const setup = (position) => {
  const work = path.join(root, `case-${++n}`);
  fs.cpSync(path.join(here, '見本', '入力'), work, { recursive: true });
  const tmp = path.join(work, 'tmp'); fs.mkdirSync(tmp);
  spawnSync(process.execPath, [path.join(here, '..', 'find-rule-set.mjs'), tmp, '規約の一式', 'スキル'], { cwd: work });
  const base = JSON.parse(fs.readFileSync(path.join(here, '見本', '結果', '変更の位置.json'), 'utf8'));
  fs.writeFileSync(path.join(tmp, '変更の位置.json'), JSON.stringify({ ...base, ...position }));
  return { work, tmp };
};
const run = (c) => spawnSync(process.execPath, [script, c.tmp], { cwd: c.work, encoding: 'utf8' });
const result = (c) => JSON.parse(fs.readFileSync(path.join(c.tmp, '参照の一覧.json'), 'utf8'));

test('観点を直すときは、前の観点の参照を持つファイルを集め、消す規則への参照の一覧は「なし」', () => {
  const c = setup({});
  assert.equal(run(c).status, 0);
  const r = result(c);
  assert.deepEqual(r.観点の対応表, [{ 前: 'SKILL.md の語と行の繰り返し', 後: 'SKILL.md の使わない語' }]);
  assert.deepEqual(r.参照のあるファイルの一覧, ['規約の一式/skill-writing-rule/skill-writing-rule.md', '規約の一式/skill-template-rule/skill-template-rule.md', 'スキル/summarizing-logs/SKILL.md']);
  assert.equal(r.消す規則への参照の一覧, 'なし');
});

test('消すときは、消す規則への参照の行を集め、観点の対応表と参照のあるファイルの一覧は「なし」', () => {
  const c = setup({ 変更の種類: '消す', 直したあとの観点: 'なし' });
  assert.equal(run(c).status, 0);
  const r = result(c);
  assert.equal(r.観点の対応表, 'なし');
  assert.equal(r.参照のあるファイルの一覧, 'なし');
  assert.equal(r.消す規則への参照の一覧.length, 3);
  assert.deepEqual(r.消す規則への参照の一覧[0], { パス: '規約の一式/skill-writing-rule/skill-writing-rule.md', 行の番号: 41, 行: '- `SKILL.md` の使い方の例は、規則「SKILL.md の語と行の繰り返し」の語を持たない、発動する依頼の文とする。' });
});

test('追加するときと、観点を変えずに直すときは、どれも「なし」', () => {
  const c = setup({ 変更の種類: '直す', 直したあとの観点: 'なし', 参照の修正の要否: '要らない' });
  assert.equal(run(c).status, 0);
  assert.deepEqual(result(c), { 観点の対応表: 'なし', 参照のあるファイルの一覧: 'なし', 消す規則への参照の一覧: 'なし' });
});

test('読めないファイルがあるときは 1 と中止の 2 行で、引数がないときは 2 で終わる', () => {
  const c = setup({});
  fs.rmSync(path.join(c.work, 'スキル', 'summarizing-logs', 'SKILL.md'));
  const r = run(c);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: スキル\/summarizing-logs\/SKILL\.md を検索できない。$/m);
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
