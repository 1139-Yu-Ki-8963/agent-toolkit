#!/usr/bin/env node
// 目的: find-rule-set.mjs が、見本の入力で入力の一覧を書いて 0 で終わり、4 ファイルのどれかがないか 2 件以上あるとき、rule-writing-rule.md がないとき、スキルが 0 件のときに 1 と中止の 2 行で終わり、引数が足りないときに 2 で終わるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の find-rule-set.mjs、見本/入力/ の下のファイル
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
const script = path.join(here, '..', 'find-rule-set.mjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'find-rule-set-')));
after(() => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
const setup = () => {
  const work = path.join(root, `case-${++n}`);
  fs.cpSync(path.join(here, '見本', '入力'), work, { recursive: true });
  const tmp = path.join(work, 'tmp'); fs.mkdirSync(tmp);
  return { work, tmp };
};
const run = (c, ...a) => spawnSync(process.execPath, [script, ...a], { cwd: c.work, encoding: 'utf8' });

test('見本の入力で、4 ファイルのパス、rule-writing-rule のパス、スキルのファイルの一覧を書いて 0 で終わる', () => {
  const c = setup();
  const r = run(c, c.tmp, '規約の一式', 'スキル');
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(fs.readFileSync(path.join(c.tmp, '入力の一覧.json'), 'utf8'));
  assert.equal(j.規約の一式のパス.規約集, '規約の一式/skill-writing-rule/skill-writing-rule.md');
  assert.equal(j.規約の一式のパス.完成例, '規約の一式/skill-template-completed-example/skill-completed-example.md');
  assert.equal(j['規約集 rule-writing-rule のパス'], `${c.work}/rules/rule-writing/rule-writing-rule.md`);
  assert.deepEqual(j.スキルの一式のファイルの一覧, [{ スキルのフォルダ: 'スキル/summarizing-logs', ファイル: ['スキル/summarizing-logs/SKILL.md', 'スキル/summarizing-logs/references/全スキル共通の決まり.md'] }]);
});

test('4 ファイルのどれかがないときと 2 件以上あるときは、1 と中止の 2 行で終わる', () => {
  const c = setup();
  fs.rmSync(path.join(c.work, '規約の一式', 'skill-template'), { recursive: true });
  fs.mkdirSync(path.join(c.work, '規約の一式', 'copy'));
  fs.copyFileSync(path.join(c.work, '規約の一式', 'skill-writing-rule', 'skill-writing-rule.md'), path.join(c.work, '規約の一式', 'copy', 'skill-writing-rule.md'));
  const r = run(c, c.tmp, '規約の一式', 'スキル');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: skill-template\.md が見つからない。skill-writing-rule\.md が 2 件以上ある。$/m);
  assert.match(r.stderr, /^ユーザーが次にすること: 規約の一式のフォルダの下を名前ごとに 1 件にしてから/m);
});

test('rule-writing-rule.md が .claude/rules/ の下にあるときも、見つけて 0 で終わる', () => {
  const c = setup();
  fs.mkdirSync(path.join(c.work, '.claude'));
  fs.renameSync(path.join(c.work, 'rules'), path.join(c.work, '.claude', 'rules'));
  const r = run(c, c.tmp, '規約の一式', 'スキル');
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(fs.readFileSync(path.join(c.tmp, '入力の一覧.json'), 'utf8'));
  assert.equal(j['規約集 rule-writing-rule のパス'], `${c.work}/.claude/rules/rule-writing/rule-writing-rule.md`);
});

test('rule-writing-rule.md がないときと、スキルが 0 件のときは、1 で終わる', () => {
  const c = setup();
  fs.rmSync(path.join(c.work, 'rules'), { recursive: true });
  const r = run(c, c.tmp, '規約の一式', 'スキル');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /rules\/rule-writing\/rule-writing-rule\.md が見つからない。/);
  const d = setup();
  const r2 = run(d, d.tmp, '規約の一式', '設計書');
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /^理由: 設計書 にスキルがない。$/m);
});

test('引数が足りないときは 2 で終わる', () => {
  const c = setup();
  assert.equal(run(c, c.tmp).status, 2);
});
