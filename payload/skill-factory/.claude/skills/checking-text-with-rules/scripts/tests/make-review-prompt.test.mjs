#!/usr/bin/env node
// 目的: make-review-prompt.mjs が、対象のファイルを集めて空欄を埋めた指示文を書き、ない規約集とない対象と引数の誤りで止まるかを確かめる
// 引数: なし
// 読むもの: 1 つ上の make-review-prompt.mjs と、2 つ上の references/突き合わせの指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const script = path.join(import.meta.dirname, '..', 'make-review-prompt.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const place = (t) => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-review-prompt-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [f, text] of [['rule.md', '# 規約\n'], ['docs/b.md', 'b\n'], ['docs/sub/a.html', '<p>a</p>\n'], ['docs/c.txt', 'c\n'], ['one.htm', '<p>1</p>\n']]) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  const work = path.join(dir, 'work');
  fs.mkdirSync(work);
  return { dir, work };
};

test('フォルダの下の文書とファイルを集め、3 つの空欄を 1 行に 1 つの値で埋める', (t) => {
  const { dir, work } = place(t);
  const r = run(work, `- ${dir}/docs\n\`${dir}/one.htm\``, `${dir}/rule.md`, '| 。 | すべての規則 | 依頼で決めた |\n| 申請 | rule.md 語 | 決まった名前 |');
  assert.equal(r.status, 0, r.stderr);
  const files = JSON.parse(fs.readFileSync(path.join(work, '対象のファイルの一覧.json'), 'utf8')).対象のファイルの一覧;
  assert.deepEqual(files, ['docs/b.md', 'docs/sub/a.html', 'one.htm'].map((f) => `${dir}/${f}`));
  const out = fs.readFileSync(path.join(work, '委任の指示文.md'), 'utf8');
  assert.ok(out.startsWith('レビュアーは、'), '指示文のコードブロックの中身から始まる');
  assert.ok(out.includes(`\n   ${files.join('\n   ')}\n`), '対象のファイルのパスを、空欄の字下げで書き込む');
  assert.ok(out.includes(`\n   ${dir}/rule.md\n`), '規約集のパスを書き込む');
  assert.ok(out.includes('\n   | 。 | すべての規則 | 依頼で決めた |\n   | 申請 | rule.md 語 | 決まった名前 |\n'), '直さないと決めた箇所を書き込む');
  for (const blank of ['<規約集のパスの一覧>', '<対象のファイルのパスの一覧>', '<直さないと決めた箇所の一覧>']) assert.ok(!out.includes(blank), `空欄 ${blank} が残らない`);
  assert.ok(out.includes('\n### サブエージェントが返す書式\n') && out.trimEnd().endsWith('指摘なし\n```'), '返す書式の終わりまで続ける');
});

test('ない規約集、文書のない対象、引数の誤りで止まり、理由と次にすることを出す', (t) => {
  const { dir, work } = place(t);
  for (const [args, status, word] of [
    [[work, `${dir}/docs`, `${dir}/none.md`, 'なし'], 1, 'none.md がない'],
    [[work, `${dir}/docs/c.txt`, `${dir}/rule.md`, 'なし'], 1, 'c.txt に'],
    [[work, `${dir}/none`, `${dir}/rule.md`, 'なし'], 1, 'none に'],
    [[work, `${dir}/docs`, `${dir}/rule.md`], 2, '引数が'],
  ]) {
    const r = run(...args);
    assert.equal(r.status, status, r.stderr);
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
    assert.ok(r.stderr.includes(word), r.stderr);
  }
  assert.deepEqual(fs.readdirSync(work), [], '止まったときは、何も書かない');
});
